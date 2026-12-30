// Saving prices and reading them back as chart history, on a real PostgreSQL. Skipped
// unless TEST_DATABASE_URL points at a disposable database; runs in a private schema.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const skip = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL is not set";
const SCHEMA = `tradestream_test_${process.pid}`;
const MIN = 60_000;
const realFetch = globalThis.fetch;

// 11:00 in New York on the last finished weekday, so the test works at any time of any day.
const eleven = new Date();
do eleven.setUTCDate(eleven.getUTCDate() - 1); while ([0, 6].includes(eleven.getUTCDay()));
const T = eleven.setUTCHours(16, 0, 0, 0);

let pool, history, db;
let yahooCalls = 0;

before(async () => {
  if (skip) return;
  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${SCHEMA}`);
  await admin.query(`SET search_path TO ${SCHEMA}`);
  await admin.query(readFileSync(new URL("../sql/schema.sql", import.meta.url), "utf8"));
  await admin.end();

  const url = new URL(TEST_DATABASE_URL);
  url.searchParams.set("options", `-c search_path=${SCHEMA}`);
  process.env.DATABASE_URL = url.toString();
  db = await import("../src/db.js");
  pool = db.pool;
  history = await import("../src/services/priceHistory.js");
});

beforeEach(async () => {
  if (skip) return;
  await history.flushPrices();
  await pool.query("DELETE FROM price_candles");
});

after(async () => {
  globalThis.fetch = realFetch;
  if (skip) return;
  await pool.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
  await pool.end();
});

const candle = (timestamp, open, high, low, close) => ({ timestamp, open, high, low, close });
const yahooReplies = (reply) => {
  globalThis.fetch = async () => { yahooCalls += 1; return reply(); };
};

// Runs first: a refusal pauses Yahoo for every later test in this file.
test("our own prices win, and Yahoo only fills the gaps", { skip }, async () => {
  yahooReplies(() => Response.json({ chart: { result: [{
    timestamp: [T / 1000, T / 1000 + 300],
    indicators: { quote: [{ open: [1, 50], high: [1, 52], low: [1, 49], close: [1, 51] }] },
  }] } }));
  history.recordPrice("MSFT", 100, T);
  await history.flushPrices();
  assert.deepEqual(await history.getPriceHistory("MSFT", 5), [
    candle(T, 100, 100, 100, 100), candle(T + 5 * MIN, 50, 52, 49, 51),
  ]);
});

test("when Yahoo refuses, history has our prices only, never trades made on this site", { skip }, async () => {
  yahooReplies(() => new Response("Too Many Requests", { status: 429 }));
  const { rows: [u] } = await pool.query("INSERT INTO users (name, email, password_hash) VALUES ('A', 'a@test', 'x') RETURNING id");
  const { rows: [o] } = await pool.query(
    `INSERT INTO orders (user_id, symbol, side, order_type, price, quantity, remaining_quantity)
     VALUES ($1, 'AAPL', 'BUY', 'LIMIT', 0.12, 1, 0) RETURNING id`, [u.id]);
  await pool.query(
    `INSERT INTO trades (symbol, buy_order_id, sell_order_id, buyer_id, seller_id, price, quantity, total_value)
     VALUES ('AAPL', $1, $1, $2, $2, 0.12, 1, 0.12)`, [o.id, u.id]);
  yahooCalls = 0;
  assert.deepEqual(await history.getPriceHistory("AAPL", 5), []);

  for (const [price, at] of [[339, T], [341, T + MIN], [338, T + 2 * MIN], [340, T + 5 * MIN]]) {
    history.recordPrice("AAPL", price, at);
  }
  await history.flushPrices();
  assert.deepEqual(await history.getPriceHistory("AAPL", 5), [
    candle(T, 339, 341, 338, 338), candle(T + 5 * MIN, 340, 340, 340, 340),
  ]);
  assert.equal(yahooCalls, 1, "a refusing Yahoo is left alone for a while");
});

test("5-minute candles combine into 30-minute candles", { skip }, async () => {
  for (const [price, minute] of [[10, 0], [15, 12], [8, 20], [12, 29], [20, 30]]) {
    history.recordPrice("NVDA", price, T + minute * MIN);
  }
  await history.flushPrices();
  assert.deepEqual(await history.getPriceHistory("NVDA", 30), [
    candle(T, 10, 15, 8, 12), candle(T + 30 * MIN, 20, 20, 20, 20),
  ]);
});

test("a restart in the middle of a candle continues it", { skip }, async () => {
  history.recordPrice("TSLA", 100, T);
  history.recordPrice("TSLA", 110, T + MIN);
  await history.flushPrices(); // the finished candle leaves memory, as in a restart
  history.recordPrice("TSLA", 90, T + 2 * MIN);
  await history.flushPrices();
  await history.flushPrices();
  assert.deepEqual(await history.getPriceHistory("TSLA", 5), [candle(T, 100, 110, 90, 90)]);
});

test("prices are kept while the database is down and saved afterwards", { skip }, async () => {
  history.recordPrice("GOOGL", 200, T);
  await pool.query("ALTER TABLE price_candles RENAME TO away");
  await assert.rejects(history.flushPrices());
  await pool.query("ALTER TABLE away RENAME TO price_candles");
  await history.flushPrices();
  assert.deepEqual(await history.getPriceHistory("GOOGL", 5), [candle(T, 200, 200, 200, 200)]);
});

test("prices outside trading hours are not saved, and old ones are deleted", { skip }, async () => {
  history.recordPrice("AAPL", 5, T - 6 * 60 * MIN);
  await history.flushPrices();
  await pool.query(`INSERT INTO price_candles VALUES
    ('AAPL', now() - interval '31 days', 1, 1, 1, 1), ('AAPL', now() - interval '29 days', 2, 2, 2, 2)`);
  await history.deleteOldPrices();
  const { rows } = await pool.query("SELECT open FROM price_candles");
  assert.deepEqual(rows.map((row) => Number(row.open)), [2]);
});

test("an existing database gets the new table at startup, repeatedly without harm", { skip }, async () => {
  await pool.query("DROP TABLE price_candles");
  await db.ensureSchemaCompatibility();
  await db.ensureSchemaCompatibility();
  history.recordPrice("AAPL", 7, T);
  await history.flushPrices();
  assert.equal((await history.getPriceHistory("AAPL", 5)).length, 1);
});

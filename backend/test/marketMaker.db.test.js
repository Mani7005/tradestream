// The market maker trading with users through the real event bus, matching engine and
// PostgreSQL settlement. Skipped unless TEST_DATABASE_URL points at a disposable
// database; runs inside a private schema that is dropped afterwards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import pg from "pg";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const skip = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL is not set";
const SCHEMA = `tradestream_test_${process.pid}`;
delete process.env.KAFKA_BROKERS; // use the in-process bus

const emitted = [];
const io = { to: (room) => ({ emit: (event, data) => emitted.push({ room, event, data }) }) };

let pool, svc, mm, bus, maker, botId;
let price = 100;
let userCount = 0;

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
  ({ pool } = await import("../src/db.js"));
  svc = await import("../src/services/orderReservationService.js");
  mm = await import("../src/services/marketMaker.js");
  bus = await import("../src/kafka/client.js");
  const { localBus } = await import("../src/kafka/localBus.js");
  settle = async () => {
    while (localBus.queues.size > 0) await new Promise((resolve) => setTimeout(resolve, 5));
  };
  const { startMatchingConsumer } = await import("../src/kafka/matchingConsumer.js");
  const { startLiveUpdates } = await import("../src/kafka/liveUpdates.js");
  await startLiveUpdates(io);
  await startMatchingConsumer();

  botId = await mm.fundBot();
  maker = newMaker();
  await quote(100);
});

after(async () => {
  if (skip) return;
  await pool.end();
  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
  await admin.end();
});

let settle;
const newMaker = () => new mm.MarketMaker({ botId, marketPrice: (s) => (s === "AAPL" ? price : null) });
const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
const orderById = (id) => one(`SELECT * FROM orders WHERE id = $1`, [id]);
const liveBotOrders = async () =>
  (await pool.query(`SELECT side, price FROM orders WHERE user_id = $1 AND status IN ('OPEN','PARTIAL') ORDER BY side`, [botId]))
    .rows.map((o) => [o.side, Number(o.price)]);

async function quote(newPrice) {
  price = newPrice;
  await maker.refresh();
  await settle();
}

async function newUser() {
  userCount += 1;
  const row = await one(
    `INSERT INTO users (name, email, password_hash) VALUES ('u', $1, 'x') RETURNING id`,
    [`u${userCount}@test.local`]
  );
  return row.id;
}

/** Places a user's order the way POST /orders does. */
async function place(userId, side, quantity, limitPrice, orderType = "LIMIT") {
  const base = { userId, symbol: "AAPL", side, orderType, price: limitPrice, stopPrice: null, quantity };
  const order = await svc.createReservedOrder(base);
  await bus.publishOrder({ ...base, id: order.id, remainingQuantity: quantity });
  await settle();
  return orderById(order.id);
}

test("a brand-new user can buy, then sell, with exact cash and shares", { skip }, async () => {
  await quote(100);
  const user = await newUser();
  assert.equal((await place(user, "BUY", 10, 105)).status, "FILLED");
  // Filled at the bot's 100.10, not at the 105 limit; the difference is released.
  assert.deepEqual(await one(`SELECT balance, reserved_balance FROM users WHERE id = $1`, [user]), {
    balance: "98999.0000",
    reserved_balance: "0.0000",
  });

  assert.equal((await place(user, "SELL", 10, null, "MARKET")).status, "FILLED");
  assert.equal((await one(`SELECT balance FROM users WHERE id = $1`, [user])).balance, "99998.0000");
  assert.equal((await one(`SELECT shares FROM portfolio_positions WHERE user_id = $1`, [user])).shares, 0);
});

test("a waiting limit order fills when the market reaches it", { skip }, async () => {
  await quote(100);
  const waiting = await place(await newUser(), "BUY", 5, 98);
  assert.equal(waiting.status, "OPEN");
  await quote(97);
  assert.equal((await orderById(waiting.id)).status, "FILLED");
});

test("buying does not move the bot's prices", { skip }, async () => {
  await quote(100);
  const user = await newUser();
  for (let i = 0; i < 5; i++) await place(user, "BUY", 1, 200);
  await quote(100);
  assert.deepEqual(await liveBotOrders(), [["BUY", 99.9], ["SELL", 100.1]]);
});

test("a restarted bot withdraws its old quotes instead of doubling them", { skip }, async () => {
  await quote(100);
  maker = newMaker();
  await maker.cancelLeftovers();
  await quote(110);
  assert.deepEqual(await liveBotOrders(), [["BUY", 109.89], ["SELL", 110.11]]);
  const bot = await one(`SELECT reserved_balance FROM users WHERE id = $1`, [botId]);
  assert.equal(bot.reserved_balance, "109890.0000"); // only the one live bid
});

test("the bot never trades with itself", { skip }, async () => {
  for (const p of [100, 120, 90, 130]) await quote(p);
  const { n } = await one(`SELECT count(*)::int AS n FROM trades WHERE buyer_id = seller_id`);
  assert.equal(n, 0);
});

test("clean-up removes only old untraded quotes of the bot", { skip }, async () => {
  const user = await newUser();
  const mine = await place(user, "BUY", 1, 1);
  await svc.cancelReservedOrder(mine.id);
  assert.equal(await mm.purgeOldQuotes(botId), 0); // nothing is 10 minutes old yet

  await pool.query(`ALTER TABLE orders DISABLE TRIGGER update_orders_updated_at`);
  await pool.query(`UPDATE orders SET updated_at = now() - interval '11 minutes'`);
  const { traded } = await one(`SELECT count(*)::int AS traded FROM trades`);
  assert.ok((await mm.purgeOldQuotes(botId)) > 0);
  assert.ok(await orderById(mine.id));
  assert.equal((await one(`SELECT count(*)::int AS n FROM trades`)).n, traded);
  assert.equal((await liveBotOrders()).length, 2);
});

test("nobody can log in as the bot, and funding again keeps the same account", { skip }, async () => {
  const { password_hash } = await one(`SELECT password_hash FROM users WHERE id = $1`, [botId]);
  for (const guess of ["", "!", "password123"]) assert.equal(await bcrypt.compare(guess, password_hash), false);
  assert.equal(await mm.fundBot(), botId);
});

test("order updates go only to the order's owner", { skip }, async () => {
  await quote(100);
  const user = await newUser();
  emitted.length = 0;
  await place(user, "BUY", 1, 105);
  const rooms = new Set(emitted.filter((e) => e.event === "order:update").map((e) => e.room));
  assert.deepEqual([...rooms].sort(), [`portfolio:${botId}`, `portfolio:${user}`].sort());
});

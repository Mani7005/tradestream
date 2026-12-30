// Open orders surviving a restart, through the real event bus, matching engine and
// PostgreSQL. A restart is simulated by emptying the in-memory books. Skipped unless
// TEST_DATABASE_URL points at a disposable database; uses a private schema.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";
import { orderBooks, getOrderBook } from "../src/matchingEngine/orderBook.js";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const skip = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL is not set";
const SCHEMA = `tradestream_test_${process.pid}`;
delete process.env.KAFKA_BROKERS; // use the in-process bus

let pool, svc, bus, recovery, localBus;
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
  bus = await import("../src/kafka/client.js");
  recovery = await import("../src/services/orderRecovery.js");
  ({ localBus } = await import("../src/kafka/localBus.js"));
  const { startMatchingConsumer } = await import("../src/kafka/matchingConsumer.js");
  await startMatchingConsumer({ to: () => ({ emit() {} }) });
});

beforeEach(async () => {
  if (skip) return;
  orderBooks.clear();
  await pool.query(`TRUNCATE users, orders, trades, portfolio_positions CASCADE`);
});

after(async () => {
  if (skip) return;
  await pool.end();
  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
  await admin.end();
});

const settle = async () => {
  while (localBus.queues.size > 0) await new Promise((resolve) => setTimeout(resolve, 5));
};
const one = async (sql, params) => (await pool.query(sql, params)).rows[0];
const orderById = (id) => one(`SELECT * FROM orders WHERE id = $1`, [id]);
const reservedCash = async (id) => (await one(`SELECT reserved_balance FROM users WHERE id = $1`, [id])).reserved_balance;

async function restart() {
  orderBooks.clear();
  const count = await recovery.publishLostOrders();
  await settle();
  return count;
}

async function newUser(shares = 0) {
  userCount += 1;
  const { id } = await one(`INSERT INTO users (name, email, password_hash) VALUES ('u', $1, 'x') RETURNING id`, [
    `r${userCount}@test.local`,
  ]);
  if (shares) {
    await pool.query(`INSERT INTO portfolio_positions (user_id, symbol, shares) VALUES ($1, 'AAPL', $2)`, [id, shares]);
  }
  return id;
}

/** Saves an order the way POST /orders does. `deliver: false` is a crash before the engine got it. */
async function place(userId, side, quantity, price, { orderType = "LIMIT", stopPrice = null, deliver = true } = {}) {
  const base = { userId, symbol: "AAPL", side, orderType, price, stopPrice, quantity };
  const { id } = await svc.createReservedOrder(base);
  const message = { ...base, id, remainingQuantity: quantity };
  if (deliver) await bus.publishOrder(message);
  await settle();
  return { id, message };
}

test("a waiting order still fills after a restart", { skip }, async () => {
  const buyer = await newUser();
  const buy = await place(buyer, "BUY", 10, 100);
  assert.equal(await restart(), 1);

  await place(await newUser(10), "SELL", 10, 100);
  assert.equal((await orderById(buy.id)).status, "FILLED");
  assert.equal(await reservedCash(buyer), "0.0000");
});

test("without recovery the same order is stuck (this is the bug)", { skip }, async () => {
  const buyer = await newUser();
  const buy = await place(buyer, "BUY", 10, 100);
  orderBooks.clear();
  await place(await newUser(10), "SELL", 10, 100);
  assert.equal((await orderById(buy.id)).status, "OPEN");
  assert.equal(await reservedCash(buyer), "1000.0000");
});

test("a partly filled order returns with only what is left", { skip }, async () => {
  const buy = await place(await newUser(), "BUY", 10, 100);
  await place(await newUser(4), "SELL", 4, 100);
  await restart();
  assert.equal(getOrderBook("AAPL").bestBid().quantity, 6);
  assert.equal((await orderById(buy.id)).status, "PARTIAL");
});

test("at the same price, the order placed first still trades first", { skip }, async () => {
  const first = await place(await newUser(), "BUY", 1, 100);
  const second = await place(await newUser(), "BUY", 1, 100);
  await restart();
  await place(await newUser(1), "SELL", 1, 100);
  assert.equal((await orderById(first.id)).status, "FILLED");
  assert.equal((await orderById(second.id)).status, "OPEN");
});

test("an order can be cancelled after a restart, which frees its money", { skip }, async () => {
  const buyer = await newUser();
  const buy = await place(buyer, "BUY", 10, 100);
  await restart();
  await bus.publishOrder({ type: "CANCEL", orderId: buy.id, symbol: "AAPL", side: "BUY" });
  await settle();
  assert.equal((await orderById(buy.id)).status, "CANCELLED");
  assert.equal(await reservedCash(buyer), "0.0000");
  assert.equal(getOrderBook("AAPL").bestBid(), null);
});

test("a stop-loss is armed again and still triggers", { skip }, async () => {
  const owner = await newUser(5);
  const stop = await place(owner, "SELL", 5, null, { orderType: "STOP_LOSS", stopPrice: 90 });
  await restart();
  assert.equal((await orderById(stop.id)).status, "PENDING");

  await place(await newUser(), "BUY", 20, 89);
  await place(await newUser(1), "SELL", 1, 89); // a trade at 89 triggers the stop
  assert.equal((await orderById(stop.id)).status, "FILLED");
});

test("an order saved just before a crash is matched on restart", { skip }, async () => {
  const sell = await place(await newUser(3), "SELL", 3, 100);
  const buy = await place(await newUser(), "BUY", 3, 101, { deliver: false });
  await restart();
  assert.equal((await orderById(sell.id)).status, "FILLED");
  assert.equal((await orderById(buy.id)).status, "FILLED");
});

test("restoring twice, or receiving the original message again, never duplicates an order", { skip }, async () => {
  const buy = await place(await newUser(), "BUY", 10, 100);
  await restart();
  assert.equal(await recovery.publishLostOrders(), 0);
  await bus.publishOrder({ type: "RESTORE", orderId: buy.id, symbol: "AAPL" });
  await bus.publishOrder(buy.message);
  await settle();
  assert.equal(getOrderBook("AAPL").buyHeap.size(), 1);
});

test("an interrupted market order is cancelled, not run late", { skip }, async () => {
  const seller = await newUser(5);
  const sell = await place(seller, "SELL", 5, null, { orderType: "MARKET", deliver: false });
  await restart();
  assert.equal((await orderById(sell.id)).status, "CANCELLED");
  assert.equal((await one(`SELECT reserved_shares FROM portfolio_positions WHERE user_id = $1`, [seller])).reserved_shares, 0);
});

test("an old order with nothing reserved is cancelled so it cannot block the book", { skip }, async () => {
  const old = await one(
    `INSERT INTO orders (user_id, symbol, side, price, quantity, remaining_quantity)
     VALUES ($1, 'AAPL', 'BUY', 500, 10, 10) RETURNING id`,
    [await newUser()]
  );
  const good = await place(await newUser(), "BUY", 1, 100);
  await restart();
  assert.equal((await orderById(old.id)).status, "CANCELLED");

  const sell = await place(await newUser(1), "SELL", 1, 100);
  assert.equal((await orderById(sell.id)).status, "FILLED");
  assert.equal((await orderById(good.id)).status, "FILLED");
});

test("the minute check leaves brand-new orders alone", { skip }, async () => {
  await place(await newUser(), "BUY", 1, 100, { deliver: false });
  assert.equal(await recovery.publishLostOrders(30), 0);
  assert.equal(await recovery.publishLostOrders(0), 1);
  await settle();
});

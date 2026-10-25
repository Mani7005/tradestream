// Database-backed tests for settlement. Skipped unless TEST_DATABASE_URL points at a
// disposable PostgreSQL database; they run inside a private schema that is dropped
// afterwards, so no existing tables are read or changed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const skip = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL is not set";
const SCHEMA = `tradestream_test_${process.pid}`;

let pool;
let svc;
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
});

after(async () => {
  if (skip) return;
  await pool.end();
  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
  await admin.end();
});

async function createUser(shares = {}) {
  userCount += 1;
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, balance) VALUES ($1, $2, 'x', 100000) RETURNING id`,
    [`user ${userCount}`, `user${userCount}@test.local`]
  );
  for (const [symbol, count] of Object.entries(shares)) {
    await pool.query(`INSERT INTO portfolio_positions (user_id, symbol, shares) VALUES ($1, $2, $3)`, [
      rows[0].id,
      symbol,
      count,
    ]);
  }
  return rows[0].id;
}

const limit = (userId, side, quantity, price) =>
  svc.createReservedOrder({ userId, symbol: "AAPL", side, orderType: "LIMIT", price, stopPrice: null, quantity });

const trade = (buy, sell, quantity, price) => ({
  symbol: "AAPL",
  price,
  quantity,
  buyOrderId: buy.id,
  sellOrderId: sell.id,
  buyerId: buy.user_id,
  sellerId: sell.user_id,
});

async function orderRow(id) {
  const { rows } = await pool.query(
    `SELECT status, remaining_quantity, reserved_cash::float AS reserved_cash, reserved_quantity FROM orders WHERE id = $1`,
    [id]
  );
  return rows[0];
}

async function account(userId) {
  const { rows } = await pool.query(
    `SELECT balance::float AS balance, reserved_balance::float AS reserved_balance FROM users WHERE id = $1`,
    [userId]
  );
  return rows[0];
}

async function shares(userId) {
  const { rows } = await pool.query(
    `SELECT shares, reserved_shares FROM portfolio_positions WHERE user_id = $1 AND symbol = 'AAPL'`,
    [userId]
  );
  return rows[0] ?? { shares: 0, reserved_shares: 0 };
}

test("full settlement persists fills, balances and releases reservations", { skip }, async () => {
  const seller = await createUser({ AAPL: 10 });
  const buyer = await createUser();
  const sell = await limit(seller, "SELL", 5, 10);
  const buy = await limit(buyer, "BUY", 5, 10);

  await svc.settleReservedTrade(trade(buy, sell, 5, 10));

  assert.deepEqual(await orderRow(buy.id), { status: "FILLED", remaining_quantity: 0, reserved_cash: 0, reserved_quantity: 0 });
  assert.deepEqual(await orderRow(sell.id), { status: "FILLED", remaining_quantity: 0, reserved_cash: 0, reserved_quantity: 0 });
  assert.deepEqual(await account(buyer), { balance: 99950, reserved_balance: 0 });
  assert.deepEqual(await account(seller), { balance: 100050, reserved_balance: 0 });
  assert.deepEqual(await shares(seller), { shares: 5, reserved_shares: 0 });
  assert.deepEqual(await shares(buyer), { shares: 5, reserved_shares: 0 });
});

test("partial settlement keeps the remainder reserved; filling it releases the price improvement", { skip }, async () => {
  const sellerA = await createUser({ AAPL: 3 });
  const sellerB = await createUser({ AAPL: 2 });
  const buyer = await createUser();
  const buy = await limit(buyer, "BUY", 5, 12); // reserves 60
  const sellA = await limit(sellerA, "SELL", 3, 10);
  const sellB = await limit(sellerB, "SELL", 2, 10);

  await svc.settleReservedTrade(trade(buy, sellA, 3, 10));
  assert.deepEqual(await orderRow(buy.id), { status: "PARTIAL", remaining_quantity: 2, reserved_cash: 30, reserved_quantity: 0 });
  assert.deepEqual(await account(buyer), { balance: 99970, reserved_balance: 30 });
  assert.deepEqual(await svc.getOrderFillState(buy.id), { status: "PARTIAL", remainingQuantity: 2 });

  await svc.settleReservedTrade(trade(buy, sellB, 2, 10));
  assert.deepEqual(await orderRow(buy.id), { status: "FILLED", remaining_quantity: 0, reserved_cash: 0, reserved_quantity: 0 });
  assert.deepEqual(await account(buyer), { balance: 99950, reserved_balance: 0 });
});

test("settling the same execution twice is a no-op the second time", { skip }, async () => {
  const seller = await createUser({ AAPL: 10 });
  const buyer = await createUser();
  const sell = await limit(seller, "SELL", 10, 10);
  const buy = await limit(buyer, "BUY", 4, 10);

  const first = await svc.settleReservedTrade(trade(buy, sell, 4, 10));
  const second = await svc.settleReservedTrade(trade(buy, sell, 4, 10));

  assert.equal(first.duplicate, undefined);
  assert.equal(second.duplicate, true);
  assert.equal(second.id, first.id);
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM trades WHERE buy_order_id = $1`, [buy.id]);
  assert.equal(rows[0].n, 1);
  assert.deepEqual(await orderRow(sell.id), { status: "PARTIAL", remaining_quantity: 6, reserved_cash: 0, reserved_quantity: 6 });
  assert.deepEqual(await account(buyer), { balance: 99960, reserved_balance: 0 });
  assert.deepEqual(await shares(seller), { shares: 6, reserved_shares: 6 });
});

test("a rejected settlement rolls back completely", { skip }, async () => {
  const seller = await createUser({ AAPL: 10 });
  const buyer = await createUser();
  const sell = await limit(seller, "SELL", 2, 10);
  const buy = await limit(buyer, "BUY", 5, 10);

  await assert.rejects(svc.settleReservedTrade(trade(buy, sell, 5, 10)), svc.ReservationError);

  assert.deepEqual(await orderRow(buy.id), { status: "OPEN", remaining_quantity: 5, reserved_cash: 50, reserved_quantity: 0 });
  assert.deepEqual(await orderRow(sell.id), { status: "OPEN", remaining_quantity: 2, reserved_cash: 0, reserved_quantity: 2 });
  assert.deepEqual(await account(buyer), { balance: 100000, reserved_balance: 50 });
  assert.deepEqual(await shares(seller), { shares: 10, reserved_shares: 2 });
});

test("first fill commits, later fill fails, cancelling the remainder releases exactly what is left", { skip }, async () => {
  const sellerA = await createUser({ AAPL: 2 });
  const sellerB = await createUser({ AAPL: 5 });
  const buyer = await createUser();
  const buy = await limit(buyer, "BUY", 5, 10); // reserves 50
  const sellA = await limit(sellerA, "SELL", 2, 10);
  const sellB = await limit(sellerB, "SELL", 5, 10);
  await svc.cancelReservedOrder(sellB.id);

  await svc.settleReservedTrade(trade(buy, sellA, 2, 10));
  await assert.rejects(svc.settleReservedTrade(trade(buy, sellB, 3, 10)), svc.ReservationError);
  assert.deepEqual(await svc.getOrderFillState(buy.id), { status: "PARTIAL", remainingQuantity: 3 });

  // What the engine does after the failure: cancel the persisted remainder.
  await svc.updateOrderStateAndRelease({ id: buy.id, status: "CANCELLED", remainingQuantity: 3 });

  assert.deepEqual(await orderRow(buy.id), { status: "CANCELLED", remaining_quantity: 3, reserved_cash: 0, reserved_quantity: 0 });
  assert.deepEqual(await account(buyer), { balance: 99980, reserved_balance: 0 });
  assert.deepEqual(await shares(buyer), { shares: 2, reserved_shares: 0 });
});

// Decimal-exact money: each of these float products is slightly above the
// NUMERIC(18, 4) reservation (e.g. 100.01 * 3 = 300.03000000000003).
for (const [price, quantity, cost] of [
  [100.01, 3, "300.0300"],
  [0.1, 3, "0.3000"],
  [227.83, 7, "1594.8100"],
]) {
  test(`${price} x ${quantity} reserves exactly ${cost} and fully settles`, { skip }, async () => {
    const seller = await createUser({ AAPL: quantity });
    const buyer = await createUser();
    const sell = await limit(seller, "SELL", quantity, price);
    const buy = await limit(buyer, "BUY", quantity, price);
    assert.equal(buy.reserved_cash, cost);

    const saved = await svc.settleReservedTrade(trade(buy, sell, quantity, price));

    assert.equal(saved.total_value, cost);
    const { rows } = await pool.query(
      `SELECT u.balance::text AS balance, u.reserved_balance::text AS reserved, o.status, o.reserved_cash::text AS reserved_cash
       FROM users u JOIN orders o ON o.user_id = u.id WHERE o.id = $1`,
      [buy.id]
    );
    assert.deepEqual(rows[0], {
      balance: (100000n * 10000n - BigInt(cost.replace(".", ""))).toString().replace(/(\d{4})$/, ".$1"),
      reserved: "0.0000",
      status: "FILLED",
      reserved_cash: "0.0000",
    });
  });
}

test("partial fills at 227.83 keep exactly the remainder reserved", { skip }, async () => {
  const sellerA = await createUser({ AAPL: 3 });
  const sellerB = await createUser({ AAPL: 4 });
  const buyer = await createUser();
  const buy = await limit(buyer, "BUY", 7, 227.83);
  const sellA = await limit(sellerA, "SELL", 3, 227.83);
  const sellB = await limit(sellerB, "SELL", 4, 227.83);

  await svc.settleReservedTrade(trade(buy, sellA, 3, 227.83));
  let row = (await pool.query(`SELECT reserved_cash::text AS r, remaining_quantity FROM orders WHERE id = $1`, [buy.id])).rows[0];
  assert.deepEqual(row, { r: "911.3200", remaining_quantity: 4 });

  await svc.settleReservedTrade(trade(buy, sellB, 4, 227.83));
  row = (await pool.query(`SELECT reserved_cash::text AS r, status FROM orders WHERE id = $1`, [buy.id])).rows[0];
  assert.deepEqual(row, { r: "0.0000", status: "FILLED" });
  assert.deepEqual(await account(buyer), { balance: 98405.19, reserved_balance: 0 });
});

test("a reservation short by 0.0001 is refused and rolls back", { skip }, async () => {
  const seller = await createUser({ AAPL: 3 });
  const buyer = await createUser();
  const sell = await limit(seller, "SELL", 3, 100.01);
  const buy = await limit(buyer, "BUY", 3, 100.01);
  await pool.query(`UPDATE orders SET reserved_cash = 300.0299 WHERE id = $1`, [buy.id]);

  await assert.rejects(svc.settleReservedTrade(trade(buy, sell, 3, 100.01)), svc.ReservationError);
  assert.deepEqual(await orderRow(buy.id), { status: "OPEN", remaining_quantity: 3, reserved_cash: 300.0299, reserved_quantity: 0 });
});

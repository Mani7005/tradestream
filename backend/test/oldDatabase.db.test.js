// The live database was made from the first schema.sql, so the app must also work on that layout.
// Skipped unless TEST_DATABASE_URL points at a disposable PostgreSQL database.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import express from "express";
import pg from "pg";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const skip = TEST_DATABASE_URL ? false : "TEST_DATABASE_URL is not set";
const OLD = `old_layout_${process.pid}`;
const NEW = `new_layout_${process.pid}`;
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

let admin;
let pool;
let server;

before(async () => {
  if (skip) return;
  admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${NEW}; SET search_path TO ${NEW}`);
  await admin.query(read("../sql/schema.sql"));
  await admin.query(`CREATE SCHEMA ${OLD}; SET search_path TO ${OLD}`);
  await admin.query(read("./fixtures/original-schema.sql"));
  // A trade from before the upgrade
  await admin.query(`
    INSERT INTO users (name, email, password_hash) VALUES ('A', 'a@example.test', 'x'), ('B', 'b@example.test', 'x');
    INSERT INTO orders (user_id, symbol, side, price, quantity, remaining_quantity, status)
      VALUES (1, 'AAPL', 'BUY', 10.5, 3, 0, 'FILLED'), (2, 'AAPL', 'SELL', 10.5, 3, 0, 'FILLED');
    INSERT INTO trades (symbol, buy_order_id, sell_order_id, buyer_id, seller_id, price, quantity)
      VALUES ('AAPL', 1, 2, 1, 2, 10.5, 3);`);

  const url = new URL(TEST_DATABASE_URL);
  url.searchParams.set("options", `-c search_path=${OLD}`);
  process.env.DATABASE_URL = url.toString();
  const db = await import("../src/db.js");
  pool = db.pool;
  await db.ensureSchemaCompatibility();
  await db.ensureSchemaCompatibility(); // every restart runs it again
  const { default: auth } = await import("../src/routes/auth.js");
  server = express().use(express.json()).use("/auth", auth).listen(0);
});

after(async () => {
  if (skip) return;
  server?.close();
  await pool?.end();
  await admin.query(`DROP SCHEMA ${OLD} CASCADE; DROP SCHEMA ${NEW} CASCADE`);
  await admin.end();
});

test("an old database ends up with every column of schema.sql", { skip }, async () => {
  const { rows } = await admin.query(
    `SELECT table_name || '.' || column_name AS missing FROM information_schema.columns
     WHERE table_schema = $1 AND table_name IN (SELECT tablename FROM pg_tables WHERE schemaname = $2)
     EXCEPT
     SELECT table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = $2`,
    [NEW, OLD]
  );
  assert.deepEqual(rows, []);
});

test("people can sign up, sign in and see their profile on an old database", { skip }, async () => {
  const base = `http://localhost:${server.address().port}/auth`;
  const post = (path, body) =>
    fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const person = { name: "Old Friend", email: "friend@example.test", password: "only-for-this-test" };
  assert.equal((await post("/signup", person)).status, 201);
  const login = await post("/login", person);
  assert.equal(login.status, 200);
  const { token } = await login.json();
  assert.equal((await fetch(`${base}/profile`, { headers: { Authorization: `Bearer ${token}` } })).status, 200);
});

test("old trades keep their value and new trades settle on an old database", { skip }, async () => {
  assert.equal(Number((await pool.query("SELECT total_value FROM trades WHERE id = 1")).rows[0].total_value), 31.5);

  const { createReservedOrder, settleReservedTrade } = await import("../src/services/orderReservationService.js");
  await pool.query("INSERT INTO portfolio_positions (user_id, symbol, shares) VALUES (1, 'AAPL', 1), (2, 'AAPL', 5)");
  const order = { symbol: "AAPL", orderType: "LIMIT", price: 20, quantity: 5 };
  const buy = await createReservedOrder({ ...order, userId: 1, side: "BUY" });
  const sell = await createReservedOrder({ ...order, userId: 2, side: "SELL" });
  await settleReservedTrade({ symbol: "AAPL", buyOrderId: buy.id, sellOrderId: sell.id, buyerId: 1, sellerId: 2, price: 20, quantity: 5 });
  const { rows } = await pool.query("SELECT shares FROM portfolio_positions ORDER BY user_id");
  assert.deepEqual(rows.map((row) => row.shares), [6, 0]);
});

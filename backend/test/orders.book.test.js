// GET /orders/book/:symbol serves the matching engine's in-memory book over HTTP.
// The router is mounted on a throwaway Express app on an ephemeral port; no
// database, Kafka or Redis is contacted by this route.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import ordersRouter from "../src/routes/orders.js";
import { signToken } from "../src/middleware/auth.js";
import { getOrderBook, orderBooks } from "../src/matchingEngine/orderBook.js";

let server;
let baseUrl;
const token = signToken({ id: 1, email: "book@test.local", name: "Book Test" });

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/orders", ordersRouter);
  // Same shape as the global handler in src/index.js, so a thrown error shows up as a 500.
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const getBook = (symbol, headers = { authorization: `Bearer ${token}` }) =>
  fetch(`${baseUrl}/orders/book/${symbol}`, { headers });

let nextId = 1;
const rest = (symbol, side, price, quantity) =>
  getOrderBook(symbol).addRestingOrder({ id: nextId++, userId: 99, side, price, remainingQuantity: quantity });

test("an empty book returns 200 with the snapshot shape", async () => {
  orderBooks.delete("MSFT");
  const res = await getBook("MSFT");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.symbol, "MSFT");
  assert.deepEqual(body.bids, []);
  assert.deepEqual(body.asks, []);
  assert.equal(typeof body.timestamp, "number");
});

test("returns the engine's resting orders aggregated by price, best first", async () => {
  orderBooks.delete("AAPL");
  rest("AAPL", "BUY", 100.01, 3);
  rest("AAPL", "BUY", 100.01, 2);
  rest("AAPL", "BUY", 99.5, 4);
  rest("AAPL", "SELL", 101.25, 1);
  rest("AAPL", "SELL", 100.5, 7);

  const res = await getBook("AAPL");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.symbol, "AAPL");
  assert.deepEqual(body.bids, [
    { price: 100.01, quantity: 5 },
    { price: 99.5, quantity: 4 },
  ]);
  assert.deepEqual(body.asks, [
    { price: 100.5, quantity: 7 },
    { price: 101.25, quantity: 1 },
  ]);
  // Only price levels are exposed: no order ids or user ids.
  assert.doesNotMatch(JSON.stringify(body), /userId|"id"/);
});

test("the symbol is case-insensitive", async () => {
  orderBooks.delete("TSLA");
  rest("TSLA", "SELL", 250, 2);
  const body = await (await getBook("tsla")).json();
  assert.equal(body.symbol, "TSLA");
  assert.deepEqual(body.asks, [{ price: 250, quantity: 2 }]);
});

test("depth is limited to the 20 best price levels per side", async () => {
  orderBooks.delete("NVDA");
  for (let i = 1; i <= 25; i++) {
    rest("NVDA", "BUY", 100 - i, 1);
    rest("NVDA", "SELL", 100 + i, 1);
  }
  const body = await (await getBook("NVDA")).json();
  assert.equal(body.bids.length, 20);
  assert.equal(body.asks.length, 20);
  assert.equal(body.bids[0].price, 99);
  assert.equal(body.bids[19].price, 80);
  assert.equal(body.asks[0].price, 101);
  assert.equal(body.asks[19].price, 120);
});

test("authentication is still required", async () => {
  const missing = await getBook("AAPL", {});
  assert.equal(missing.status, 401);
  assert.equal((await missing.json()).code, "AUTH_MISSING");

  const invalid = await getBook("AAPL", { authorization: "Bearer not-a-token" });
  assert.equal(invalid.status, 401);
  assert.equal((await invalid.json()).code, "TOKEN_INVALID");
});

// The market maker's quoting rules, with the database and event bus replaced by stand-ins.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MarketMaker, quotePrices } from "../src/services/marketMaker.js";

let orders; // id -> { id, status, remaining_quantity }
let published;
let price;
let failPublish;
let maker;

beforeEach(() => {
  orders = new Map();
  published = [];
  price = 100;
  failPublish = () => false;
  maker = new MarketMaker({
    botId: 1,
    db: { query: async (_sql, [ids]) => ({ rows: ids.map((id) => orders.get(id)).filter(Boolean) }) },
    createOrder: async (order) => {
      const row = { id: orders.size + 1, status: "OPEN", remaining_quantity: order.quantity };
      orders.set(row.id, row);
      return row;
    },
    publish: async (message) => {
      if (failPublish(message)) throw new Error("bus down");
      published.push(message);
    },
    marketPrice: (symbol) => (symbol === "AAPL" ? price : null),
  });
});

const summary = () => published.map((m) => (m.type === "CANCEL" ? `CANCEL ${m.orderId}` : `${m.side} ${m.price}`));

test("quotes sit either side of the market price on the 0.01 tick and never cross", () => {
  assert.deepEqual(quotePrices(100), { bid: 99.9, ask: 100.1 });
  assert.deepEqual(quotePrices(227.823), { bid: 227.6, ask: 228.05 });
  assert.deepEqual(quotePrices(0.01), { bid: 0.01, ask: 0.02 });
});

test("quotes both sides, and only symbols that have a market price", async () => {
  await maker.refresh();
  assert.deepEqual(summary(), ["BUY 99.9", "SELL 100.1"]);
  assert.ok(published.every((m) => m.symbol === "AAPL"));
});

test("a tiny price move leaves the quotes alone", async () => {
  await maker.refresh();
  price = 100.04;
  await maker.refresh();
  assert.equal(published.length, 2);
});

test("a real price move withdraws both old quotes before placing new ones", async () => {
  await maker.refresh();
  price = 101;
  await maker.refresh();
  assert.deepEqual(summary().slice(2), ["CANCEL 1", "CANCEL 2", "BUY 100.9", "SELL 101.1"]);
});

test("quotes are replaced once more than half has been bought", async () => {
  await maker.refresh();
  orders.get(2).remaining_quantity = 500;
  await maker.refresh();
  assert.equal(published.length, 2);

  orders.get(2).remaining_quantity = 499;
  await maker.refresh();
  assert.equal(published.length, 6);
});

test("after a publishing failure the next round withdraws the half-placed quote and retries", async (t) => {
  t.mock.method(console, "error", () => {});
  failPublish = (message) => message.side === "SELL";
  await maker.refresh();
  assert.deepEqual(summary(), ["BUY 99.9"]);

  failPublish = () => false;
  await maker.refresh();
  assert.deepEqual(summary().slice(1), ["CANCEL 1", "CANCEL 2", "BUY 99.9", "SELL 100.1"]);
});

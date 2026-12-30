// Price-time priority: the best price trades first; at equal prices, the oldest order does.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MatchingEngine } from "../src/matchingEngine/matchingEngine.js";
import { orderBooks, getOrderBook } from "../src/matchingEngine/orderBook.js";

const SYMBOL = "AAPL";
let nextId = 1;
let trades;
let updates;
let engine;

beforeEach(() => {
  orderBooks.clear();
  trades = [];
  updates = [];
  engine = new MatchingEngine({
    onTrade: async (trade) => void trades.push(trade),
    onBookUpdate: async () => {},
    onOrderUpdate: async (patch) => void updates.push(patch),
    onCancelOrder: async () => true,
  });
});

async function place(side, quantity, price, orderType = "LIMIT") {
  const id = nextId++;
  await engine.processOrder({
    id, userId: id, symbol: SYMBOL, side, orderType, price, stopPrice: null, quantity, remainingQuantity: quantity,
  });
  return id;
}

const sellFills = () => trades.map((t) => [t.sellOrderId, t.price, t.quantity]);
const buyFills = () => trades.map((t) => [t.buyOrderId, t.price, t.quantity]);

test("a buy takes the cheapest sells first, at the resting orders' prices", async () => {
  const dear = await place("SELL", 1, 102);
  const cheap = await place("SELL", 1, 100);
  const middle = await place("SELL", 1, 101);
  await place("BUY", 3, 105);
  assert.deepEqual(sellFills(), [[cheap, 100, 1], [middle, 101, 1], [dear, 102, 1]]);
});

test("a sell takes the highest bids first", async () => {
  const low = await place("BUY", 1, 98);
  const high = await place("BUY", 1, 100);
  await place("SELL", 2, 95);
  assert.deepEqual(buyFills(), [[high, 100, 1], [low, 98, 1]]);
});

test("at the same price the oldest order goes first, even after a partial fill", async () => {
  const first = await place("SELL", 5, 100);
  const second = await place("SELL", 5, 100);
  await place("BUY", 2, 100);
  await place("BUY", 4, 100);
  assert.deepEqual(sellFills(), [[first, 100, 2], [first, 100, 3], [second, 100, 1]]);
});

test("prices that do not cross do not trade; both orders rest in the book", async () => {
  await place("BUY", 1, 99);
  await place("SELL", 1, 100);
  assert.equal(trades.length, 0);
  assert.equal(getOrderBook(SYMBOL).bestBid().price, 99);
  assert.equal(getOrderBook(SYMBOL).bestAsk().price, 100);
});

test("a market order's unfilled remainder is cancelled, never left in the book", async () => {
  await place("SELL", 2, 100);
  const market = await place("BUY", 5, null, "MARKET");
  assert.deepEqual(buyFills(), [[market, 100, 2]]);
  assert.equal(getOrderBook(SYMBOL).bestBid(), null);
  const last = updates.filter((u) => u.id === market).at(-1);
  assert.equal(last.status, "CANCELLED");
  assert.equal(last.remainingQuantity, 3);
});

test("a cancelled order can no longer trade", async () => {
  const cancelled = await place("SELL", 1, 100);
  const other = await place("SELL", 1, 101);
  await engine.cancelOrder({ orderId: cancelled, symbol: SYMBOL, side: "SELL" });
  await place("BUY", 1, 105);
  assert.deepEqual(sellFills(), [[other, 101, 1]]);
});

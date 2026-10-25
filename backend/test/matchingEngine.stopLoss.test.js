import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MatchingEngine } from "../src/matchingEngine/matchingEngine.js";
import { orderBooks, getOrderBook } from "../src/matchingEngine/orderBook.js";

const SYMBOL = "AAPL";
let nextId = 1;

function order(userId, side, orderType, quantity, { price = null, stopPrice = null } = {}) {
  return {
    id: nextId++,
    userId,
    symbol: SYMBOL,
    side,
    orderType,
    price,
    stopPrice,
    quantity,
    remainingQuantity: quantity,
  };
}

/** Engine with in-memory callbacks that record every fill and order-state update. */
function makeEngine({ onTrade } = {}) {
  const trades = [];
  const updates = [];
  const engine = new MatchingEngine({
    onTrade: async (trade) => {
      if (onTrade) await onTrade(trade);
      trades.push(trade);
    },
    onBookUpdate: async () => {},
    onOrderUpdate: async (patch) => updates.push(patch),
    onCancelOrder: async () => true,
  });
  const filledFor = (orderId) =>
    trades
      .filter((t) => t.sellOrderId === orderId || t.buyOrderId === orderId)
      .reduce((sum, t) => sum + t.quantity, 0);
  const terminalUpdatesFor = (orderId) =>
    updates.filter((u) => u.id === orderId && ["FILLED", "CANCELLED"].includes(u.status));
  return { engine, trades, updates, filledFor, terminalUpdatesFor };
}

/** A resting bid, then a crossing BUY/SELL pair that prints a trade at `price`. */
async function printTrade(engine, price) {
  await engine.processOrder(order(90, "BUY", "LIMIT", 1, { price }));
  await engine.processOrder(order(91, "SELL", "LIMIT", 1, { price }));
}

beforeEach(() => {
  orderBooks.clear();
});

test("a stop order with quantity 5 never executes more than 5 shares", async () => {
  const { engine, filledFor } = makeEngine();
  const stop = order(1, "SELL", "STOP_LOSS", 5, { stopPrice: 100 });
  await engine.processOrder(stop);
  await engine.processOrder(order(2, "BUY", "LIMIT", 100, { price: 98 }));

  await printTrade(engine, 99);

  assert.equal(filledFor(stop.id), 5);
});

test("a stop order triggers exactly once for a qualifying market event", async () => {
  const { engine, trades, terminalUpdatesFor } = makeEngine();
  const stop = order(1, "SELL", "STOP_LOSS", 5, { stopPrice: 100 });
  await engine.processOrder(stop);
  await engine.processOrder(order(2, "BUY", "LIMIT", 100, { price: 98 }));

  await printTrade(engine, 99);

  assert.equal(trades.filter((t) => t.sellOrderId === stop.id).length, 1);
  assert.deepEqual(terminalUpdatesFor(stop.id), [{ id: stop.id, status: "FILLED", remainingQuantity: 0 }]);
  assert.equal(getOrderBook(SYMBOL).stopOrders.length, 0);
});

test("later trades do not retrigger an already processed stop order", async () => {
  const { engine, filledFor, terminalUpdatesFor } = makeEngine();
  const stop = order(1, "SELL", "STOP_LOSS", 5, { stopPrice: 100 });
  await engine.processOrder(stop);
  await engine.processOrder(order(2, "BUY", "LIMIT", 100, { price: 98 }));

  await printTrade(engine, 99);
  await printTrade(engine, 97);
  await printTrade(engine, 96);
  await printTrade(engine, 95);

  assert.equal(filledFor(stop.id), 5);
  assert.equal(terminalUpdatesFor(stop.id).length, 1);
});

test("multiple stop orders trigger, including a cascade, without recursive duplicates", async () => {
  const { engine, filledFor, terminalUpdatesFor } = makeEngine();
  const a = order(1, "SELL", "STOP_LOSS", 5, { stopPrice: 100 });
  const b = order(3, "SELL", "STOP_LOSS", 3, { stopPrice: 99.5 });
  // Not reached by the 99 print; only triggered by the fills of a/b at 96.
  const c = order(4, "SELL", "STOP_LOSS", 2, { stopPrice: 97 });
  for (const stop of [a, b, c]) await engine.processOrder(stop);
  await engine.processOrder(order(2, "BUY", "LIMIT", 100, { price: 96 }));

  await printTrade(engine, 99);

  for (const stop of [a, b, c]) {
    assert.equal(filledFor(stop.id), stop.quantity, `stop #${stop.id} fill quantity`);
    assert.equal(terminalUpdatesFor(stop.id).length, 1, `stop #${stop.id} terminal updates`);
  }
  assert.equal(getOrderBook(SYMBOL).stopOrders.length, 0);
});

test("a stop the trigger price does not reach stays armed", async () => {
  const { engine, filledFor } = makeEngine();
  const near = order(1, "SELL", "STOP_LOSS", 5, { stopPrice: 100 });
  const far = order(3, "SELL", "STOP_LOSS", 4, { stopPrice: 50 });
  await engine.processOrder(near);
  await engine.processOrder(far);
  await engine.processOrder(order(2, "BUY", "LIMIT", 100, { price: 98 }));

  await printTrade(engine, 99);

  assert.equal(filledFor(near.id), 5);
  assert.equal(filledFor(far.id), 0);
  assert.deepEqual(getOrderBook(SYMBOL).stopOrders.map((e) => e.order.id), [far.id]);
});

test("a failed stop execution does not produce duplicate fills on later trades", async (t) => {
  t.mock.method(console, "error", () => {});
  let failNext = true;
  const failing = order(1, "SELL", "STOP_LOSS", 5, { stopPrice: 100 });
  const { engine, filledFor } = makeEngine({
    onTrade: async (trade) => {
      if (failNext && trade.sellOrderId === failing.id) {
        failNext = false;
        throw new Error("settlement failed");
      }
    },
  });
  const other = order(3, "SELL", "STOP_LOSS", 3, { stopPrice: 100 });
  await engine.processOrder(failing);
  await engine.processOrder(other);
  await engine.processOrder(order(2, "BUY", "LIMIT", 100, { price: 98 }));

  // The failure is contained to the failing stop; the triggering order still completes.
  await printTrade(engine, 99);
  // Later qualifying trades must not re-run the failed stop.
  await printTrade(engine, 97);
  await printTrade(engine, 96);

  assert.equal(filledFor(failing.id), 0);
  assert.equal(filledFor(other.id), 3);
  assert.equal(getOrderBook(SYMBOL).stopOrders.length, 0);
  assert.equal(console.error.mock.callCount(), 1);
});

// Unit tests for how the matching engine sequences settlement and reconciles its
// in-memory book. Settlement is MOCKED by FakeLedger below, which mirrors the
// contract of settleReservedTrade/getOrderFillState; it is not database-backed.
// Database behaviour is covered by orderReservationService.db.test.js.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MatchingEngine } from "../src/matchingEngine/matchingEngine.js";
import { orderBooks, getOrderBook } from "../src/matchingEngine/orderBook.js";

const SYMBOL = "MSFT";
const LIVE = ["OPEN", "PARTIAL", "PENDING"];
let nextId = 1;

class FakeLedger {
  constructor() {
    this.orders = new Map(); // id -> { status, remaining }
    this.trades = [];
    this.updates = [];
    this.failures = []; // { when: "before-commit" | "after-commit", match: (trade) => bool }
  }

  add(order) {
    this.orders.set(order.id, {
      status: order.orderType === "STOP_LOSS" ? "PENDING" : "OPEN",
      remaining: order.quantity,
    });
    return order;
  }

  failNext(when, match = () => true) {
    this.failures.push({ when, match });
  }

  settle(trade) {
    const failure = this.failures.find((f) => f.match(trade));
    if (failure) this.failures.splice(this.failures.indexOf(failure), 1);
    if (failure?.when === "before-commit") throw new Error("settlement failed before commit");

    const existing = this.trades.find(
      (t) => t.buyOrderId === trade.buyOrderId && t.sellOrderId === trade.sellOrderId
    );
    if (existing) return { ...existing, duplicate: true };

    for (const id of [trade.buyOrderId, trade.sellOrderId]) {
      const order = this.orders.get(id);
      if (!LIVE.includes(order.status) || order.remaining < trade.quantity) {
        throw new Error(`order ${id} cannot fill ${trade.quantity}`);
      }
    }
    for (const id of [trade.buyOrderId, trade.sellOrderId]) {
      const order = this.orders.get(id);
      order.remaining -= trade.quantity;
      order.status = order.remaining === 0 ? "FILLED" : "PARTIAL";
    }
    this.trades.push(trade);

    if (failure?.when === "after-commit") throw new Error("connection lost after COMMIT");
    return { ...trade };
  }

  state(id) {
    const order = this.orders.get(id);
    return order ? { status: order.status, remainingQuantity: order.remaining } : null;
  }

  update(patch) {
    this.updates.push(patch);
    const order = this.orders.get(patch.id);
    order.status = patch.status;
    order.remaining = patch.remainingQuantity;
  }

  filled(id) {
    return this.trades
      .filter((t) => t.buyOrderId === id || t.sellOrderId === id)
      .reduce((sum, t) => sum + t.quantity, 0);
  }
}

function makeEngine(ledger, { failOrderUpdates = false } = {}) {
  return new MatchingEngine({
    onTrade: async (trade) => ledger.settle(trade),
    onBookUpdate: async () => {},
    onOrderUpdate: async (patch) => {
      if (failOrderUpdates) throw new Error("status update failed");
      ledger.update(patch);
    },
    onCancelOrder: async () => true,
    getOrderState: async (id) => ledger.state(id),
  });
}

function order(ledger, userId, side, orderType, quantity, { price = null, stopPrice = null } = {}) {
  return ledger.add({
    id: nextId++,
    userId,
    symbol: SYMBOL,
    side,
    orderType,
    price,
    stopPrice,
    quantity,
    remainingQuantity: quantity,
  });
}

/** Every resting entry must show exactly the quantity the ledger has left for it. */
function assertBookMatchesLedger(ledger) {
  const book = getOrderBook(SYMBOL);
  for (const entry of [...book.buyHeap.items, ...book.sellHeap.items]) {
    const persisted = ledger.state(entry.id);
    assert.ok(LIVE.includes(persisted.status), `order ${entry.id} is in the book but ${persisted.status}`);
    assert.equal(entry.quantity, persisted.remainingQuantity, `order ${entry.id} book quantity`);
  }
}

const restingQty = (id) =>
  [...getOrderBook(SYMBOL).buyHeap.items, ...getOrderBook(SYMBOL).sellHeap.items].find((e) => e.id === id)
    ?.quantity;

beforeEach((t) => {
  orderBooks.clear();
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
});

test("successful full settlement fills both orders and empties the book", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 5, { price: 10 });
  await engine.processOrder(ask);
  await engine.processOrder(bid);

  assert.equal(ledger.trades.length, 1);
  assert.deepEqual(ledger.state(ask.id), { status: "FILLED", remainingQuantity: 0 });
  assert.deepEqual(ledger.state(bid.id), { status: "FILLED", remainingQuantity: 0 });
  assert.equal(restingQty(ask.id), undefined);
  assert.equal(restingQty(bid.id), undefined);
});

test("successful partial settlement leaves the remainder resting with the persisted quantity", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 3, { price: 10 });
  await engine.processOrder(ask);
  await engine.processOrder(bid);

  assert.deepEqual(ledger.state(ask.id), { status: "PARTIAL", remainingQuantity: 2 });
  assert.deepEqual(ledger.state(bid.id), { status: "FILLED", remainingQuantity: 0 });
  assert.equal(restingQty(ask.id), 2);
  assertBookMatchesLedger(ledger);
});

test("failure before any fill commits changes nothing in the book and cancels the incoming remainder", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 5, { price: 10 });
  await engine.processOrder(ask);
  ledger.failNext("before-commit");
  await engine.processOrder(bid);

  assert.equal(ledger.trades.length, 0);
  assert.equal(restingQty(ask.id), 5);
  assert.equal(restingQty(bid.id), undefined, "incoming order must not rest after a failed fill");
  // The CANCELLED update is what releases the unused reservation in the real service.
  assert.deepEqual(ledger.updates.at(-1), { id: bid.id, status: "CANCELLED", remainingQuantity: 5 });
  assertBookMatchesLedger(ledger);
});

test("first fill commits and a later fill fails: committed fill kept, remainder reconciled and cancelled", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const cheap = order(ledger, 1, "SELL", "LIMIT", 2, { price: 10 });
  const dear = order(ledger, 3, "SELL", "LIMIT", 5, { price: 11 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 5, { price: 11 });
  await engine.processOrder(cheap);
  await engine.processOrder(dear);
  ledger.failNext("before-commit", (trade) => trade.sellOrderId === dear.id);
  const { triggeredTrades } = await engine.processOrder(bid);

  assert.equal(ledger.filled(bid.id), 2);
  assert.deepEqual(triggeredTrades.map((t) => t.sellOrderId), [cheap.id]);
  // Persisted remaining reflects exactly the committed fill.
  assert.equal(ledger.state(bid.id).remainingQuantity, 3);
  assert.deepEqual(ledger.updates.at(-1), { id: bid.id, status: "CANCELLED", remainingQuantity: 3 });
  assert.equal(restingQty(cheap.id), undefined);
  assert.equal(restingQty(dear.id), 5, "failed counterparty must keep its full quantity");
  assertBookMatchesLedger(ledger);
});

test("a fill that commits but reports failure is reconciled from the database", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 3, { price: 10 });
  await engine.processOrder(ask);
  ledger.failNext("after-commit");
  await engine.processOrder(bid);

  assert.equal(ledger.trades.length, 1);
  assert.equal(restingQty(ask.id), 2, "book takes the committed quantity");
  assert.deepEqual(ledger.state(bid.id), { status: "FILLED", remainingQuantity: 0 });
  assert.ok(!ledger.updates.some((u) => u.id === bid.id && u.status === "CANCELLED"));
  assertBookMatchesLedger(ledger);
});

test("a failed status update after a committed fill does not corrupt the book", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger, { failOrderUpdates: true });
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 3, { price: 10 });
  await engine.processOrder(ask);
  await engine.processOrder(bid);

  assert.equal(ledger.trades.length, 1);
  assert.equal(restingQty(ask.id), 2);
  assertBookMatchesLedger(ledger);
});

test("duplicate processing of an already committed execution does not settle it twice", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 5, { price: 10 });
  await engine.processOrder(ask);
  // The execution was committed by an earlier delivery the book never saw.
  ledger.settle({ symbol: SYMBOL, price: 10, quantity: 5, buyOrderId: bid.id, sellOrderId: ask.id, buyerId: 2, sellerId: 1 });

  const { triggeredTrades } = await engine.processOrder({ ...bid });

  assert.equal(ledger.trades.length, 1);
  assert.equal(ledger.filled(bid.id), 5);
  assert.deepEqual(triggeredTrades, []);
  assert.equal(restingQty(ask.id), undefined, "filled counterparty is removed from the book");
  assertBookMatchesLedger(ledger);
});

test("the book reconciles a stale resting order rejected by settlement", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  await engine.processOrder(ask);
  // The database knows the resting order has only 1 share left; the book still says 5.
  ledger.orders.get(ask.id).remaining = 1;
  ledger.orders.get(ask.id).status = "PARTIAL";

  const bid = order(ledger, 2, "BUY", "LIMIT", 3, { price: 10 });
  await engine.processOrder(bid);

  assert.equal(ledger.trades.length, 0);
  assert.equal(restingQty(ask.id), 1);
  assertBookMatchesLedger(ledger);
});

test("without readable persisted state, the incoming order is neither rested nor cancelled", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  engine.getOrderState = async () => {
    throw new Error("database unavailable");
  };
  const ask = order(ledger, 1, "SELL", "LIMIT", 5, { price: 10 });
  const bid = order(ledger, 2, "BUY", "LIMIT", 5, { price: 10 });
  await engine.processOrder(ask);
  ledger.failNext("before-commit");
  await engine.processOrder(bid);

  assert.equal(restingQty(ask.id), 5);
  assert.equal(restingQty(bid.id), undefined);
  assert.ok(!ledger.updates.some((u) => u.id === bid.id));
});

test("committed fills still drive price and stop triggers when a later fill fails", async () => {
  const ledger = new FakeLedger();
  const engine = makeEngine(ledger);
  const stop = order(ledger, 5, "SELL", "STOP_LOSS", 1, { stopPrice: 10 });
  const buyerOfStop = order(ledger, 6, "BUY", "LIMIT", 1, { price: 8 });
  const cheap = order(ledger, 1, "SELL", "LIMIT", 1, { price: 9 });
  const dear = order(ledger, 3, "SELL", "LIMIT", 5, { price: 11 });
  for (const o of [stop, buyerOfStop, cheap, dear]) await engine.processOrder(o);

  ledger.failNext("before-commit", (trade) => trade.sellOrderId === dear.id);
  await engine.processOrder(order(ledger, 2, "BUY", "LIMIT", 5, { price: 11 }));

  // The committed print at 9 triggers the stop even though the next fill failed.
  assert.equal(ledger.filled(stop.id), 1);
  assertBookMatchesLedger(ledger);
});

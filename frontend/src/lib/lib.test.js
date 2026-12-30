import { test } from "node:test";
import assert from "node:assert/strict";
import { signedMoney, signedPercent } from "./format.js";
import { applyPrice, availableCash, availableShares, dayChange, describeOrder, isTradingHours, priceToFillNow } from "./trading.js";

test("gains and losses show one sign, in front of the dollar", () => {
  assert.equal(signedMoney(1234.5), "+$1,234.50");
  assert.equal(signedMoney(-5), "-$5.00");
  assert.equal(signedMoney(-0.001), "$0.00");
  assert.equal(signedPercent(0.5), "+0.50%");
  assert.equal(signedPercent(-0.01), "-0.01%");
  assert.equal(signedPercent(-0.001), "0.00%");
});

test("a new price updates the position and every total", () => {
  const portfolio = {
    user: { balance: "1000.0000" }, totalMarketValue: 300, netWorth: 1300,
    positions: [
      { symbol: "AAPL", shares: 2, average_price: "100.0000", marketValue: 200 },
      { symbol: "MSFT", shares: 1, average_price: "100.0000", marketValue: 100 },
    ],
  };
  const next = applyPrice(portfolio, "AAPL", 110);
  assert.equal(next.positions[0].unrealizedPnl, 20);
  assert.equal(next.positions[0].unrealizedPnlPct, 10);
  assert.equal(next.totalMarketValue, 320);
  assert.equal(next.netWorth, 1320);
  assert.equal(applyPrice(portfolio, "TSLA", 5), portfolio);
  assert.equal(applyPrice(null, "AAPL", 5), null);
});

test("the fill-now price crosses the best offer on the other side", () => {
  const book = { bids: [{ price: 99.9 }], asks: [{ price: 100.1 }] };
  assert.equal(priceToFillNow(book, "BUY"), "100.21");
  assert.equal(priceToFillNow(book, "SELL"), "99.80");
  assert.equal(priceToFillNow({ bids: [], asks: [] }, "BUY"), null);
});

test("an order's status is described in plain words", () => {
  const order = { id: 7, quantity: 10, remaining_quantity: 4 };
  assert.match(describeOrder({ ...order, status: "PARTIAL" }), /6 of 10/);
  assert.match(describeOrder({ ...order, status: "OPEN" }), /waiting/);
  assert.match(describeOrder({ ...order, status: "FILLED" }), /complete/);
});

test("money and shares held by waiting orders are not available", () => {
  const portfolio = { user: { balance: "1000.0000" }, positions: [{ symbol: "AAPL", shares: 10 }] };
  const orders = [
    { symbol: "AAPL", status: "OPEN", reserved_cash: "250.5000", reserved_quantity: 0 },
    { symbol: "AAPL", status: "PARTIAL", reserved_cash: "0.0000", reserved_quantity: 4 },
    { symbol: "MSFT", status: "OPEN", reserved_cash: "0.0000", reserved_quantity: 3 },
    { symbol: "AAPL", status: "CANCELLED", reserved_cash: "99.0000", reserved_quantity: 9 },
  ];
  assert.equal(availableCash(portfolio, orders), 749.5);
  assert.equal(availableShares(portfolio, orders, "AAPL"), 6);
  assert.equal(availableShares(portfolio, [], "TSLA"), 0);
});

test("the day change is measured from the previous close, and never guessed", () => {
  assert.deepEqual(dayChange({ price: 99, previousClose: 100 }), { amount: -1, percent: -1 });
  assert.equal(dayChange({ price: 99 }), null);
  assert.equal(dayChange(undefined), null);
});

test("trading hours follow New York", () => {
  assert.equal(isTradingHours(Date.parse("2026-12-30T14:30:00Z")), true);
  assert.equal(isTradingHours(Date.parse("2026-12-30T21:00:00Z")), false);
  assert.equal(isTradingHours(Date.parse("2026-12-27T16:00:00Z")), false);
});

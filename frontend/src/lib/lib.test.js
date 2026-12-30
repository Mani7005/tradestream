import { test } from "node:test";
import assert from "node:assert/strict";
import { signedMoney, signedPercent } from "./format.js";
import { applyPrice, describeOrder, priceToFillNow } from "./trading.js";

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

import { test } from "node:test";
import assert from "node:assert/strict";
import { isTradingHours, parseYahooCandles } from "../src/services/priceHistory.js";

test("trading hours follow New York, in winter and in summer", () => {
  assert.equal(isTradingHours(Date.parse("2026-12-30T14:25:00Z")), false);
  assert.equal(isTradingHours(Date.parse("2026-12-30T14:30:00Z")), true);
  assert.equal(isTradingHours(Date.parse("2026-12-30T20:55:00Z")), true);
  assert.equal(isTradingHours(Date.parse("2026-12-30T21:00:00Z")), false);
  assert.equal(isTradingHours(Date.parse("2026-07-01T13:30:00Z")), true); // clocks moved
  assert.equal(isTradingHours(Date.parse("2026-12-27T16:00:00Z")), false); // Sunday
});

test("Yahoo's empty slots never become a price of $0, and its newest entry joins its candle", () => {
  const start = Date.parse("2026-12-30T15:00:00Z") / 1000;
  const chart = { chart: { result: [{
    timestamp: [start, start + 300, start + 600, start + 725],
    indicators: { quote: [{
      open: [10, null, 11, 12], high: [12, null, 12, 15], low: [9, null, 10, 12], close: [11, null, 12, 14],
    }] },
  }] } };
  assert.deepEqual(parseYahooCandles(chart, 5), [
    { timestamp: start * 1000, open: 10, high: 12, low: 9, close: 11 },
    { timestamp: (start + 600) * 1000, open: 11, high: 15, low: 10, close: 14 },
  ]);
  assert.deepEqual(parseYahooCandles({ chart: { result: null } }, 5), []);
});

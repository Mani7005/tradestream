import { test } from "node:test";
import assert from "node:assert/strict";
import { addTick, lastTradingDays, updateCandles, tradeMarkers, priceDomain } from "./chartData.js";

const MIN = 60_000;
const range = { intervalMinutes: 5, count: 3 };

test("ticks closer than 2 seconds update the last point; later ones add a point", () => {
  let points = addTick([], 100, 10_000);
  points = addTick(points, 101, 11_000);
  assert.deepEqual(points, [{ t: 10_000, close: 101 }]);
  points = addTick(points, 102, 12_000);
  assert.equal(points.length, 2);
});

test("ticks older than 15 minutes drop off", () => {
  const points = addTick([{ t: 0, close: 1 }, { t: 10 * MIN, close: 2 }], 3, 16 * MIN);
  assert.deepEqual(points.map((p) => p.close), [2, 3]);
});

test("a live price moves the current candle's close, high and low", () => {
  const candle = { t: 0, open: 10, high: 12, low: 9, close: 11 };
  assert.deepEqual(updateCandles([candle], 13, 4 * MIN, range), [{ ...candle, high: 13, close: 13 }]);
  assert.deepEqual(updateCandles([candle], 8, 4 * MIN, range), [{ ...candle, low: 8, close: 8 }]);
});

test("a new candle starts when the interval is over, and old ones are dropped", () => {
  const candles = [0, 5, 10].map((m) => ({ t: m * MIN, open: 1, high: 1, low: 1, close: 1 }));
  const next = updateCandles(candles, 2, 16 * MIN, range);
  assert.deepEqual(next.map((c) => c.t / MIN), [5, 10, 15]);
  assert.deepEqual(next.at(-1), { t: 15 * MIN, open: 2, high: 2, low: 2, close: 2 });
});

test("a day with missing candles is not filled up with older days", () => {
  const at = (iso) => ({ t: Date.parse(iso) });
  const monday = at("2026-12-28T15:00:00Z");
  const tuesday = [at("2026-12-29T15:00:00Z"), at("2026-12-29T20:55:00Z")];
  assert.deepEqual(lastTradingDays([monday, ...tuesday], 1), tuesday);
  assert.deepEqual(lastTradingDays([monday, ...tuesday], 5), [monday, ...tuesday]);
  assert.deepEqual(lastTradingDays([], 1), []);
});

test("only the user's visible trades in this symbol are marked, on the nearest point", () => {
  const points = [{ t: 10_000 }, { t: 20_000 }];
  const trade = (id, symbol, at, buyer_id) => ({
    id, symbol, buyer_id, price: "5.0000", quantity: 1, executed_at: new Date(at).toISOString(),
  });
  const markers = tradeMarkers(
    [trade(1, "AAPL", 18_000, 7), trade(2, "AAPL", 11_000, 99), trade(3, "MSFT", 15_000, 7), trade(4, "AAPL", 1_000, 7)],
    points, "AAPL", 7
  );
  assert.deepEqual(markers.map((m) => [m.id, m.t, m.side, m.price]), [[1, 20_000, "BUY", 5], [2, 10_000, "SELL", 5]]);
});

test("the price axis has room even when the price is flat", () => {
  const [low, high] = priceDomain([{ close: 100 }, { close: 100 }], []);
  assert.ok(low < 100 && high > 100);
});

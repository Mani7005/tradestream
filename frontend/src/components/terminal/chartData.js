// The live chart's data rules, kept free of React so they can be tested on their own.

const LIVE_WINDOW_MS = 15 * 60_000;
const TICK_SPACING_MS = 2_000;

export const RANGES = {
  LIVE: { label: "Live", caption: "last 15 minutes" },
  // One US trading day is 78 five-minute candles or 13 half-hour candles.
  "1D": { label: "1D", caption: "last trading day", intervalMinutes: 5, count: 78, days: 1 },
  "5D": { label: "5D", caption: "last 5 trading days", intervalMinutes: 30, count: 65, days: 5 },
};

const newYorkDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "short" });

/** Candles of the newest trading days. Counting candles instead would reach into older days when some are missing. */
export function lastTradingDays(candles, days) {
  const dayOf = (candle) => newYorkDay.format(candle.t);
  const wanted = new Set([...new Set(candles.map(dayOf))].slice(-days));
  return candles.filter((candle) => wanted.has(dayOf(candle)));
}

/** Adds a live price, keeping one point per 2 seconds and only the last 15 minutes. */
export function addTick(points, price, now) {
  const last = points.at(-1);
  if (last && now - last.t < TICK_SPACING_MS) return [...points.slice(0, -1), { ...last, close: price }];
  return [...points.filter((p) => p.t >= now - LIVE_WINDOW_MS), { t: now, close: price }];
}

/** Moves the newest candle with the live price, or starts a new one when its time is up. */
export function updateCandles(candles, price, now, { intervalMinutes, count }) {
  const intervalMs = intervalMinutes * 60_000;
  const last = candles.at(-1);
  if (last && now < last.t + intervalMs) {
    const moved = { ...last, close: price, high: Math.max(last.high, price), low: Math.min(last.low, price) };
    return [...candles.slice(0, -1), moved];
  }
  const t = Math.floor(now / intervalMs) * intervalMs;
  return [...candles, { t, open: price, high: price, low: price, close: price }].slice(-count);
}

/** The user's own trades in this symbol, each attached to the chart point nearest in time. */
export function tradeMarkers(trades, points, symbol, userId) {
  if (points.length === 0) return [];
  return trades
    .filter((trade) => trade.symbol === symbol)
    .map((trade) => ({ ...trade, at: new Date(trade.executed_at).getTime() }))
    .filter((trade) => trade.at >= points[0].t)
    .map((trade) => ({
      id: trade.id,
      t: points.reduce((best, p) => (Math.abs(p.t - trade.at) < Math.abs(best - trade.at) ? p.t : best), points[0].t),
      price: Number(trade.price),
      quantity: trade.quantity,
      side: trade.buyer_id === userId ? "BUY" : "SELL",
    }));
}

/** Price axis limits: everything visible plus a little room above and below. */
export function priceDomain(points, markers) {
  const values = [
    ...points.flatMap((p) => [p.low ?? p.close, p.high ?? p.close]),
    ...markers.map((m) => m.price),
  ];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const room = (max - min) * 0.08 || max * 0.001;
  return [min - room, max + room];
}

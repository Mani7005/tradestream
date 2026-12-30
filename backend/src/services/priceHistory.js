// The past prices behind the 1D and 5D charts. Real feed prices are saved as 5-minute
// candles in PostgreSQL, so the chart does not depend on an outside site that may refuse
// us. Yahoo only fills the gaps, for example while the server was asleep. Trades made on
// this exchange are never used: a test trade at $0.12 is not a market price.
import { pool } from "../db.js";

const MINUTE_MS = 60_000;
const CANDLE_MS = 5 * MINUTE_MS;
const SAVE_EVERY_MS = 15_000;
const CLEAN_EVERY_MS = 60 * MINUTE_MS;
const KEEP_DAYS = 30;
const HISTORY_DAYS = 7; // covers 5 trading days
const YAHOO_FRESH_MS = 5 * MINUTE_MS;
const YAHOO_PAUSE_MS = 15 * MINUTE_MS;

const unsaved = new Map(); // "symbol start" -> candle

const newYorkTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23",
});

/** Regular US trading hours: Monday to Friday, 9:30 to 16:00 in New York. */
export function isTradingHours(at) {
  const { weekday, hour, minute } = Object.fromEntries(
    newYorkTime.formatToParts(at).map(({ type, value }) => [type, value])
  );
  const minutes = Number(hour) * 60 + Number(minute);
  return !["Sat", "Sun"].includes(weekday) && minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

function addPrice(candle, { high, low, close }) {
  candle.high = Math.max(candle.high, high);
  candle.low = Math.min(candle.low, low);
  candle.close = close;
}

/** Adds one real market price to its 5-minute candle. Saved by the next flush. */
export function recordPrice(symbol, price, at = Date.now()) {
  if (!Number.isFinite(price) || price <= 0) return;
  const timestamp = Math.floor(at / CANDLE_MS) * CANDLE_MS;
  const key = `${symbol} ${timestamp}`;
  const candle = unsaved.get(key);
  if (candle) addPrice(candle, { high: price, low: price, close: price });
  else if (isTradingHours(timestamp)) {
    unsaved.set(key, { symbol, timestamp, open: price, high: price, low: price, close: price });
  }
}

/** Writes the candles to the database. Safe to repeat, and to continue after a restart. */
export async function flushPrices(now = Date.now()) {
  for (const [key, c] of [...unsaved]) {
    await pool.query(
      `INSERT INTO price_candles AS saved (symbol, started_at, open, high, low, close)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (symbol, started_at) DO UPDATE SET
         high = GREATEST(saved.high, EXCLUDED.high),
         low = LEAST(saved.low, EXCLUDED.low),
         close = EXCLUDED.close`,
      [c.symbol, new Date(c.timestamp), c.open, c.high, c.low, c.close]
    );
    // A finished candle cannot change any more. After an error it stays here and is retried.
    if (c.timestamp + CANDLE_MS <= now) unsaved.delete(key);
  }
}

export async function deleteOldPrices() {
  await pool.query("DELETE FROM price_candles WHERE started_at < now() - make_interval(days => $1)", [KEEP_DAYS]);
}

/** Starts saving. Returns a function that stops it and saves what is left. */
export function startPriceHistory() {
  const warn = (err) => console.warn("[history] could not save prices, will retry:", err.message);
  let saving = Promise.resolve();
  const save = () => (saving = saving.then(() => flushPrices()).catch(warn));
  const clean = () => deleteOldPrices().catch(warn);

  clean();
  const timers = [setInterval(save, SAVE_EVERY_MS), setInterval(clean, CLEAN_EVERY_MS)];
  return () => {
    timers.forEach(clearInterval);
    return save();
  };
}

async function getSavedCandles(symbol, intervalMinutes) {
  const { rows } = await pool.query(
    `SELECT floor(extract(epoch FROM started_at) / $2::int) * $2::int AS start,
            (array_agg(open ORDER BY started_at))[1] AS open,
            max(high) AS high,
            min(low) AS low,
            (array_agg(close ORDER BY started_at DESC))[1] AS close
     FROM price_candles
     WHERE symbol = $1 AND started_at > now() - make_interval(days => $3)
     GROUP BY start
     ORDER BY start`,
    [symbol, intervalMinutes * 60, HISTORY_DAYS]
  );
  return rows.map((row) => ({
    timestamp: Number(row.start) * 1000,
    open: Number(row.open),
    high: Number(row.high),
    low: Number(row.low),
    close: Number(row.close),
  }));
}

/** Yahoo's reply as candles on our own time grid, without the empty slots it reports as null. */
export function parseYahooCandles(chart, intervalMinutes) {
  const result = chart?.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  if (!result?.timestamp || !quote) return [];

  const intervalMs = intervalMinutes * MINUTE_MS;
  const candles = new Map();
  result.timestamp.forEach((seconds, i) => {
    const [open, high, low, close] = [quote.open[i], quote.high[i], quote.low[i], quote.close[i]];
    if (![open, high, low, close].every((price) => price > 0)) return;
    // The newest entry carries the current time instead of the start of its candle.
    const timestamp = Math.floor((seconds * 1000) / intervalMs) * intervalMs;
    const existing = candles.get(timestamp);
    if (existing) addPrice(existing, { high, low, close });
    else candles.set(timestamp, { timestamp, open, high, low, close });
  });
  return [...candles.values()];
}

const yahooCache = new Map(); // "symbol interval" -> { at, candles }
let yahooPausedUntil = 0;

async function getYahooCandles(symbol, intervalMinutes) {
  const key = `${symbol} ${intervalMinutes}`;
  const cached = yahooCache.get(key);
  const now = Date.now();
  if (cached && now - cached.at < YAHOO_FRESH_MS) return cached.candles;
  if (now >= yahooPausedUntil) {
    try {
      const response = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=${intervalMinutes}m&range=5d&includePrePost=false`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const candles = parseYahooCandles(await response.json(), intervalMinutes);
      yahooCache.set(key, { at: now, candles });
      return candles;
    } catch (err) {
      yahooPausedUntil = now + YAHOO_PAUSE_MS; // asking again at once only prolongs a block
      console.warn(`[history] Yahoo unavailable for ${symbol}, using saved prices only:`, err.message);
    }
  }
  return cached?.candles ?? [];
}

/** Past candles, oldest first: our own saved prices, with Yahoo only where we have none. */
export async function getPriceHistory(symbol, intervalMinutes) {
  const [saved, yahoo] = await Promise.all([
    getSavedCandles(symbol, intervalMinutes),
    getYahooCandles(symbol, intervalMinutes),
  ]);
  const candles = new Map([...yahoo, ...saved].map((candle) => [candle.timestamp, candle]));
  return [...candles.values()].sort((a, b) => a.timestamp - b.timestamp);
}

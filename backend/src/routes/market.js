import { Router } from "express";
import { pool } from "../db.js";
import { cacheJson, getCachedJson, getLatestPrice } from "../redisClient.js";
import { SYMBOLS, getRecentTicks, isSimulated } from "../services/marketDataService.js";


const router = Router();


// Fallback prices used when both Redis and Finnhub are unavailable
const FALLBACK_PRICES = {
  AAPL: 227.82,
  MSFT: 441.13,
  NVDA: 134.65,
  TSLA: 248.50,
  GOOGL: 176.30,
};

router.get("/symbols", async (_req, res) => {
  const apiKey = process.env.FINNHUB_API_KEY;

  const prices = await Promise.all(
    SYMBOLS.map(async (symbol) => {
      // 1. Try Redis / in-memory cache first
      let price = await getLatestPrice(symbol);

      // 2. If cache misses, try Finnhub (only if key is set)
      if (!price && apiKey) {
        try {
          const response = await fetch(
            `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${apiKey}`,
            { signal: AbortSignal.timeout(3000) }
          );
          const data = await response.json();
          price = data.c;
        } catch (err) {
          console.warn(`[market] Finnhub quote unavailable for ${symbol}:`, err.message);
        }
      }

      // 3. Fall back to hardcoded realistic prices
      if (!price) {
        price = FALLBACK_PRICES[symbol] || 100;
      }

      return {
        symbol,
        price: Number(price),
      };
    })
  );

  res.json({ symbols: prices });
});

router.get("/price/:symbol", async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  const price = await getLatestPrice(symbol);
  if (!price) return res.status(404).json({ error: "Unknown symbol" });
  res.json({ symbol, price: Number(price) });
});



async function getTradeCandles(symbol, intervalMinutes) {
  const result = await pool.query(
    `
    SELECT
      to_timestamp(floor(extract(epoch from executed_at) / ($2 * 60)) * ($2 * 60)) AS bucket,
      (array_agg(price ORDER BY executed_at ASC))[1] AS open,
      max(price) AS high,
      min(price) AS low,
      (array_agg(price ORDER BY executed_at DESC))[1] AS close,
      sum(quantity) AS volume
    FROM trades
    WHERE symbol = $1
    GROUP BY bucket
    ORDER BY bucket ASC
    LIMIT 500
    `,
    [symbol, intervalMinutes]
  );
  return result.rows.map((candle) => ({
    timestamp: new Date(candle.bucket).getTime(),
    open: Number(candle.open),
    high: Number(candle.high),
    low: Number(candle.low),
    close: Number(candle.close),
    volume: Number(candle.volume),
  }));
}

async function getYahooCandles(symbol, intervalMinutes) {
  const period2 = Math.floor(Date.now() / 1000);
  const period1 = period2 - 7 * 24 * 60 * 60;
  const response = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=${intervalMinutes}m&period1=${period1}&period2=${period2}&includePrePost=false`,
    { signal: AbortSignal.timeout(5000) }
  );
  const chart = await response.json();
  const result = chart.chart?.result?.[0];
  const quote = result?.indicators?.quote?.[0];
  if (!response.ok || !result?.timestamp || !quote) return null;

  return result.timestamp
    .map((timestamp, index) => ({
      timestamp: timestamp * 1000,
      open: Number(quote.open[index]),
      high: Number(quote.high[index]),
      low: Number(quote.low[index]),
      close: Number(quote.close[index]),
      volume: Number(quote.volume[index]),
    }))
    .filter((candle) => Number.isFinite(candle.close))
    .slice(-500);
}

router.get("/ticks/:symbol", (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  if (!SYMBOLS.includes(symbol)) return res.status(400).json({ error: "Unknown symbol" });
  res.json({ symbol, simulated: isSimulated(), ticks: getRecentTicks(symbol) });
});

router.get("/candles/:symbol", async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  const intervalMinutes = Number(req.query.intervalMinutes) || 5;
  if (!SYMBOLS.includes(symbol)) return res.status(400).json({ error: "Unknown symbol" });
  if (![1, 5, 15, 30, 60].includes(intervalMinutes)) {
    return res.status(400).json({ error: "intervalMinutes must be 1, 5, 15, 30, or 60" });
  }

  const cacheKey = `candles:${symbol}:${intervalMinutes}`;
  const cached = await getCachedJson(cacheKey);
  if (cached) return res.json({ symbol, intervalMinutes, source: "finnhub", candles: cached });

  const apiKey = process.env.FINNHUB_API_KEY;
  if (apiKey) {
    try {
      const to = Math.floor(Date.now() / 1000);
      // Include the preceding session when the dashboard is opened on a weekend,
      // market holiday, or before the current trading day has produced candles.
      const from = to - 7 * 24 * 60 * 60;
      const response = await fetch(
        `https://finnhub.io/api/v1/stock/candle?symbol=${symbol}&resolution=${intervalMinutes}&from=${from}&to=${to}&token=${apiKey}`,
        { signal: AbortSignal.timeout(5000) }
      );
      const data = await response.json();
      if (response.ok && data.s === "ok" && Array.isArray(data.t)) {
        const candles = data.t.map((timestamp, index) => ({
          timestamp: timestamp * 1000,
          open: Number(data.o[index]),
          high: Number(data.h[index]),
          low: Number(data.l[index]),
          close: Number(data.c[index]),
          volume: Number(data.v[index]),
        })).slice(-500);
        await cacheJson(cacheKey, candles, 30);
        return res.json({ symbol, intervalMinutes, source: "finnhub", candles });
      }
    } catch (err) {
      console.warn(`[market] candle history unavailable for ${symbol}:`, err.message);
    }
  }

  try {
    const candles = await getYahooCandles(symbol, intervalMinutes);
    if (candles?.length) {
      await cacheJson(cacheKey, candles, 30);
      return res.json({ symbol, intervalMinutes, source: "yahoo", candles });
    }
  } catch (err) {
    console.warn(`[market] Yahoo candle history unavailable for ${symbol}:`, err.message);
  }

  const candles = await getTradeCandles(symbol, intervalMinutes);
  res.json({ symbol, intervalMinutes, source: "trades", candles });
});

export default router;

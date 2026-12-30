import { Router } from "express";
import { getLatestPrice } from "../redisClient.js";
import { getPriceHistory } from "../services/priceHistory.js";
import { SYMBOLS, getPreviousClose, getRecentTicks, getReferencePrice, isSimulated } from "../services/marketDataService.js";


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
      // 1. The market's price, or the last known one just after a restart
      let price = getReferencePrice(symbol) ?? await getLatestPrice(symbol);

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
        previousClose: getPreviousClose(symbol),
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


router.get("/ticks/:symbol", (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  if (!SYMBOLS.includes(symbol)) return res.status(400).json({ error: "Unknown symbol" });
  res.json({ symbol, simulated: isSimulated(), ticks: getRecentTicks(symbol) });
});

router.get("/candles/:symbol", async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  const intervalMinutes = Number(req.query.intervalMinutes) || 5;
  if (!SYMBOLS.includes(symbol)) return res.status(400).json({ error: "Unknown symbol" });
  // Longer candles would not line up with the market's 9:30 opening.
  if (![5, 15, 30].includes(intervalMinutes)) {
    return res.status(400).json({ error: "intervalMinutes must be 5, 15, or 30" });
  }

  try {
    res.json({ symbol, intervalMinutes, candles: await getPriceHistory(symbol, intervalMinutes) });
  } catch (err) {
    console.error(`[history] could not load ${symbol}:`, err.message);
    res.status(500).json({ error: "Price history is unavailable" });
  }
});

export default router;

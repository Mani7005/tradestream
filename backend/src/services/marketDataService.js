import WebSocket from "ws";
import { setLatestPrice } from "../redisClient.js";
import { recordPrice } from "./priceHistory.js";

export const SYMBOLS = [
  "AAPL",
  "MSFT",
  "NVDA",
  "TSLA",
  "GOOGL",
];

// Realistic base prices for simulation fallback
const BASE_PRICES = {
  AAPL: 227.82,
  MSFT: 441.13,
  NVDA: 134.65,
  TSLA: 248.50,
  GOOGL: 176.30,
};

// Prices reported by the market feed only. The shared "latest price" is also overwritten
// by trades on this exchange, so quoting from it would let a user walk the price up with
// tiny trades and then sell to the market maker at the inflated price.
const referencePrices = new Map(); // symbol -> { price, at }
const previousCloses = new Map(); // symbol -> price
const STALE_AFTER_MS = 60_000;
const recentTicks = new Map(); // symbol -> [{ timestamp, price }]
const TICK_SPACING_MS = 2_000;
const TICK_WINDOW_MS = 15 * 60_000;

function recordFeedPrice(symbol, price) {
  if (!Number.isFinite(price) || price <= 0) return;
  const at = Date.now();
  referencePrices.set(symbol, { price, at });

  // Keep the last 15 minutes, one point per 2 seconds, so the live chart opens already filled.
  const ticks = recentTicks.get(symbol) ?? [];
  recentTicks.set(symbol, ticks);
  const last = ticks.at(-1);
  if (last && at - last.timestamp < TICK_SPACING_MS) last.price = price;
  else ticks.push({ timestamp: at, price });
  while (ticks[0].timestamp < at - TICK_WINDOW_MS) ticks.shift();
}

export function getRecentTicks(symbol) {
  return recentTicks.get(symbol) ?? [];
}

/** True when prices come from the built-in simulation rather than a real market feed. */
export function isSimulated() {
  return !process.env.FINNHUB_API_KEY;
}

/** The price at the end of the previous trading day, or null when it is not known. */
export function getPreviousClose(symbol) {
  return previousCloses.get(symbol) ?? null;
}

/** The feed's last price for a symbol, or null before the first one arrives. */
export function getReferencePrice(symbol) {
  return referencePrices.get(symbol)?.price ?? null;
}

let socket = null;
let reconnectTimer = null;
let reconnectDelay = 5000;

export function startMarketDataFeed(io) {
  const apiKey = process.env.FINNHUB_API_KEY;

  if (!apiKey) {
    console.warn("[market] FINNHUB_API_KEY not set — starting simulated market data feed");
    startSimulatedFeed(io);
    return;
  }

  // The live feed is silent while the market is closed, so ask for a quote for any
  // symbol that has had no tick for a minute (and for all of them at startup).
  async function refreshQuietSymbols() {
    for (const symbol of SYMBOLS) {
      const last = referencePrices.get(symbol);
      if (last && Date.now() - last.at < STALE_AFTER_MS) continue;
      try {
        const response = await fetch(`https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${apiKey}`, {
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const quote = await response.json();
        recordFeedPrice(symbol, Number(quote.c));
        if (quote.pc > 0) previousCloses.set(symbol, Number(quote.pc));
      } catch (err) {
        console.warn(`[market] no quote for ${symbol}:`, err.message);
      }
    }
  }
  refreshQuietSymbols();
  setInterval(refreshQuietSymbols, STALE_AFTER_MS);

  function connect() {
    if (socket) {
      socket.removeAllListeners();
      socket.terminate();
    }

    socket = new WebSocket(`wss://ws.finnhub.io?token=${apiKey}`);

    socket.on("open", () => {
      console.log("[market] Connected to Finnhub");
      reconnectDelay = 5000; // reset backoff on successful connect
      SYMBOLS.forEach(symbol => {
        socket.send(JSON.stringify({ type: "subscribe", symbol }));
      });
    });

    socket.on("message", async (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        if (message.type !== "trade") return;
        for (const trade of message.data) {
          recordFeedPrice(trade.s, trade.p);
          // Only real market trades enter the history: not simulated prices, and not the last
          // known price loaded at startup, which would look like trading on a holiday.
          recordPrice(trade.s, trade.p);
          try {
            await setLatestPrice(trade.s, trade.p);
          } catch (err) {
            console.error("[market] Redis write failed:", err.message);
          }
          io.emit("market:price", {
            symbol: trade.s,
            price: trade.p,
            timestamp: trade.t,
          });
        }
      } catch (err) {
        console.error("[market] Error processing message:", err);
      }
    });

    socket.on("close", () => {
      console.log(`[market] Finnhub disconnected — reconnecting in ${reconnectDelay / 1000}s`);
      reconnectTimer = setTimeout(() => {
        reconnectDelay = Math.min(reconnectDelay * 2, 60_000); // cap at 60 s
        connect();
      }, reconnectDelay);
    });

    socket.on("error", (err) => {
      console.error("[market] WebSocket error:", err.message);
      // close event will fire after error and trigger reconnect
    });
  }

  connect();
}

/**
 * Simulated market data feed — produces realistic random-walk price movements
 * so the dashboard charts and live ticker work even without a Finnhub API key.
 * Each symbol gets a slightly different update interval to mimic real markets.
 */
async function startSimulatedFeed(io) {
  // Start from the real last price when it is available, so the simulation continues the
  // historical chart instead of jumping away from it.
  const anchors = { ...BASE_PRICES };
  await Promise.all(SYMBOLS.map(async (symbol) => {
    try {
      const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`, {
        signal: AbortSignal.timeout(5000),
      });
      const price = Number((await response.json()).chart?.result?.[0]?.meta?.regularMarketPrice);
      if (price > 0) anchors[symbol] = price;
    } catch (err) {
      console.warn(`[market] no real starting price for ${symbol}, using ${anchors[symbol]}:`, err.message);
    }
  }));
  const currentPrices = { ...anchors };

  // Seed initial prices into cache
  for (const [symbol, price] of Object.entries(currentPrices)) {
    recordFeedPrice(symbol, price);
    previousCloses.set(symbol, price);
    setLatestPrice(symbol, price).catch(() => {});
  }

  // Emit price ticks on a staggered interval per symbol
  SYMBOLS.forEach((symbol, idx) => {
    const interval = 2000 + idx * 400 + Math.random() * 800; // 2–4s per symbol
    setInterval(async () => {
      const prev = currentPrices[symbol];
      // Random walk: ±0.15% per tick, pulled gently back towards the starting price. Any
      // steady drift would be free money, because the market maker always trades.
      const delta = prev * (Math.random() - 0.5) * 0.003 + (anchors[symbol] - prev) * 0.005;
      const next = Math.max(prev * 0.95, Math.min(prev * 1.05, prev + delta));
      const price = parseFloat(next.toFixed(2));
      currentPrices[symbol] = price;
      recordFeedPrice(symbol, price);

      try {
        await setLatestPrice(symbol, price);
      } catch (err) {
        // non-critical — the emit below still works
      }

      io.emit("market:price", {
        symbol,
        price,
        timestamp: Date.now(),
      });
    }, interval);
  });

  console.log("[market] Simulated feed started for:", SYMBOLS.join(", "));
}
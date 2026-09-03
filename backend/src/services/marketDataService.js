import WebSocket from "ws";
import { setLatestPrice } from "../redisClient.js";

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
function startSimulatedFeed(io) {
  const currentPrices = { ...BASE_PRICES };

  // Seed initial prices into cache
  for (const [symbol, price] of Object.entries(currentPrices)) {
    setLatestPrice(symbol, price).catch(() => {});
  }

  // Emit price ticks on a staggered interval per symbol
  SYMBOLS.forEach((symbol, idx) => {
    const interval = 2000 + idx * 400 + Math.random() * 800; // 2–4s per symbol
    setInterval(async () => {
      const prev = currentPrices[symbol];
      // Random walk: ±0.15% per tick, biased slightly upward
      const delta = prev * (Math.random() - 0.48) * 0.003;
      const next = Math.max(prev * 0.95, Math.min(prev * 1.05, prev + delta));
      const price = parseFloat(next.toFixed(2));
      currentPrices[symbol] = price;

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
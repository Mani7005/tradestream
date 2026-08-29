import WebSocket from "ws";
import { setLatestPrice } from "../redisClient.js";

export const SYMBOLS = [
  "AAPL",
  "MSFT",
  "NVDA",
  "TSLA",
  "GOOGL",
];

let socket = null;
let reconnectTimer = null;
let reconnectDelay = 5000;

export function startMarketDataFeed(io) {
  const apiKey = process.env.FINNHUB_API_KEY;

  if (!apiKey) {
    console.warn("[market] FINNHUB_API_KEY not set — market data feed disabled");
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
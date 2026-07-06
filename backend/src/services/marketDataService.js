import WebSocket from "ws";
import dotenv from "dotenv";
import { setLatestPrice, getLatestPrice } from "../redisClient.js";



export const SYMBOLS = [
  "AAPL",
  "MSFT",
  "NVDA",
  "TSLA",
  "GOOGL",
];

let socket = null;

export async function startMarketDataFeed(io) {
  console.log("FINNHUB_API_KEY exists?", !!process.env.FINNHUB_API_KEY);
  console.log("FINNHUB_API_KEY length:", process.env.FINNHUB_API_KEY?.length);
  const apiKey = process.env.FINNHUB_API_KEY;

  if (!apiKey) {
    throw new Error("Missing FINNHUB_API_KEY");
  }

  socket = new WebSocket(
    `wss://ws.finnhub.io?token=${apiKey}`
  );

  socket.on("open", () => {
    console.log("[market] Connected to Finnhub");

    SYMBOLS.forEach(symbol => {
      socket.send(
        JSON.stringify({
          type: "subscribe",
          symbol
        })
      );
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
    console.log("[market] Finnhub disconnected");
  });

  socket.on("error", err => {
    console.error(err);
  });
}
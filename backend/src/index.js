import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";

import authRoutes from "./routes/auth.js";
import orderRoutes from "./routes/orders.js";
import portfolioRoutes from "./routes/portfolio.js";
import marketRoutes from "./routes/market.js";

import { createSocketServer } from "./websocket.js";
import { connectProducer } from "./kafka/client.js";
import { startLiveUpdates } from "./kafka/liveUpdates.js";
import { startMatchingConsumer } from "./kafka/matchingConsumer.js";
import { startMarketDataFeed } from "./services/marketDataService.js";
import { startMarketMaker } from "./services/marketMaker.js";
import { startOrderRecovery } from "./services/orderRecovery.js";
import { startPriceHistory } from "./services/priceHistory.js";
import { pool, ensureSchemaCompatibility } from "./db.js";

const PORT = process.env.PORT || 4000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// CORS configuration with domain support
const corsOptions = {
  origin: FRONTEND_URL,
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400, // 24 hours
};

async function waitForPostgres(retries = 20, delayMs = 1500) {
  for (let i = 0; i < retries; i++) {
    try {
      await pool.query("SELECT 1");
      console.log("[postgres] connected");
      return;
    } catch (err) {
      console.log(`[postgres] not ready yet (attempt ${i + 1}/${retries})...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error("Postgres did not become ready in time");
}

async function waitForKafka(retries = 20, delayMs = 1500) {
  for (let i = 0; i < retries; i++) {
    try {
      await connectProducer();
      return;
    } catch (err) {
      console.log(`[kafka] not ready yet (attempt ${i + 1}/${retries})...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error("Kafka did not become ready in time");
}

async function main() {
  await waitForPostgres();
  await ensureSchemaCompatibility();
  await waitForKafka();

  const app = express();

  // CORS with proper domain configuration
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "10mb", extended: true }));

  // Health check endpoint
  app.get("/health", (_req, res) => 
    res.json({ 
      status: "ok",
      timestamp: new Date().toISOString(),
      version: "1.0.0"
    })
  );

  // API Routes
  app.use("/auth", authRoutes);
  app.use("/orders", orderRoutes);
  app.use("/portfolio", portfolioRoutes);
  app.use("/market", marketRoutes);

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error("[error]", err);
    
    // Don't expose internal errors in production
    const isDev = process.env.NODE_ENV === "development";
    const message = isDev ? err.message : "Internal server error";
    
    res.status(err.status || 500).json({ 
      error: message,
      ...(isDev && { stack: err.stack })
    });
  });

  const httpServer = http.createServer(app);
  const io = createSocketServer(httpServer, corsOptions);

  await startLiveUpdates(io); // before the engine, so that its first updates are not missed
  await startMatchingConsumer();
  // Before the market maker and before new orders are accepted, so waiting users go first.
  const stopOrderRecovery = await startOrderRecovery();
  startMarketDataFeed(io);
  const stopPriceHistory = startPriceHistory();
  const stopMarketMaker = await startMarketMaker();

  httpServer.listen(PORT, () => {
    console.log(`[tradestream] backend listening on port ${PORT}`);
    console.log(`[cors] allowing requests from ${FRONTEND_URL}`);
    console.log(`[environment] NODE_ENV=${process.env.NODE_ENV || 'development'}`);
  });

  // Graceful shutdown
  process.on("SIGTERM", async () => {
    console.log("[shutdown] SIGTERM received, closing server...");
    stopMarketMaker();
    stopOrderRecovery();
    await stopPriceHistory(); // saves the last few seconds of prices
    httpServer.close(() => {
      console.log("[shutdown] server closed");
      process.exit(0);
    });
  });
}

main().catch((err) => {
  console.error("[fatal]", err);
  process.exit(1);
});

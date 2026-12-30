import { Server } from "socket.io";
import { requireAuth } from "./middleware/auth.js";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "./config/jwt.js";

export function createSocketServer(httpServer, corsOptions = {}) {
  // Configure Socket.IO with proper CORS
  const ioOptions = {
    cors: {
      origin: corsOptions.origin || "http://localhost:5173",
      credentials: true,
      methods: ["GET", "POST"],
    },
    transports: ["websocket", "polling"],
    maxHttpBufferSize: 1e6, // 1MB
  };

  const io = new Server(httpServer, ioOptions);

  // Middleware for authentication
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) {
      return next(new Error("Missing authentication token"));
    }

    try {
      const payload = jwt.verify(token, JWT_SECRET);
      socket.userId = payload.id;
      socket.userEmail = payload.email;
      next();
    } catch (err) {
      return next(new Error("Invalid or expired token"));
    }
  });

  // Connection handler
  io.on("connection", (socket) => {
    console.log(`[socket] user ${socket.userId} connected: ${socket.id}`);

    // Every user always receives updates about their own orders and portfolio.
    socket.join(`portfolio:${socket.userId}`);

    // Track user connections
    socket.on("subscribe_market", (symbol) => {
      const room = `market:${symbol}`;
      socket.join(room);
      console.log(`[socket] user ${socket.userId} subscribed to ${symbol}`);
    });

    socket.on("unsubscribe_market", (symbol) => {
      const room = `market:${symbol}`;
      socket.leave(room);
      console.log(`[socket] user ${socket.userId} unsubscribed from ${symbol}`);
    });

    socket.on("subscribe_portfolio", () => {
      const room = `portfolio:${socket.userId}`;
      socket.join(room);
      console.log(`[socket] user ${socket.userId} subscribed to portfolio updates`);
    });

    socket.on("unsubscribe_portfolio", () => {
      const room = `portfolio:${socket.userId}`;
      socket.leave(room);
    });

    // Error handler
    socket.on("error", (error) => {
      console.error(`[socket] error from user ${socket.userId}:`, error);
    });

    // Disconnection handler
    socket.on("disconnect", (reason) => {
      console.log(`[socket] user ${socket.userId} disconnected: ${reason}`);
    });
  });

  return io;
}

// Helper functions for emitting events
export function emitMarketUpdate(io, symbol, data) {
  io.to(`market:${symbol}`).emit("market_update", {
    symbol,
    ...data,
    timestamp: new Date().toISOString(),
  });
}

export function emitOrderUpdate(io, userId, order) {
  io.to(`portfolio:${userId}`).emit("order_update", {
    ...order,
    timestamp: new Date().toISOString(),
  });
}

export function emitTradeExecution(io, buyerId, sellerId, trade) {
  io.to(`portfolio:${buyerId}`).emit("trade_executed", {
    role: "buyer",
    ...trade,
    timestamp: new Date().toISOString(),
  });

  io.to(`portfolio:${sellerId}`).emit("trade_executed", {
    role: "seller",
    ...trade,
    timestamp: new Date().toISOString(),
  });
}

export function emitPortfolioUpdate(io, userId, portfolio) {
  io.to(`portfolio:${userId}`).emit("portfolio_update", {
    ...portfolio,
    timestamp: new Date().toISOString(),
  });
}

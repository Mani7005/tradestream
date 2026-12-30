import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { publishOrder, publishAudit } from "../kafka/client.js";
import { getOrderBook } from "../matchingEngine/orderBook.js";
import { SYMBOLS } from "../services/marketDataService.js";
import { createReservedOrder, ReservationError } from "../services/orderReservationService.js";
import { isValidPrice, isValidQuantity, MAX_PRICE, MAX_QUANTITY } from "../services/money.js";

const router = Router();

router.use(requireAuth);

const VALID_TYPES = ["LIMIT", "MARKET", "STOP_LOSS"];
const PRICE_RULE = `a number from 0.01 to ${MAX_PRICE} with at most 2 decimal places`;

const isAbsent = (value) => value === undefined || value === null;

router.post("/", rateLimit({ windowMs: 10_000, max: 15 }), async (req, res) => {
  const { symbol, side, quantity, price, stopPrice, orderType = "LIMIT" } = req.body;
  const userId = req.user.id;

  if (!symbol || !SYMBOLS.includes(symbol)) {
    return res.status(400).json({ error: `symbol must be one of ${SYMBOLS.join(", ")}` });
  }
  if (!["BUY", "SELL"].includes(side)) {
    return res.status(400).json({ error: "side must be BUY or SELL" });
  }
  if (!VALID_TYPES.includes(orderType)) {
    return res.status(400).json({ error: `orderType must be one of ${VALID_TYPES.join(", ")}` });
  }
  if (!isValidQuantity(quantity)) {
    return res.status(400).json({ error: `quantity must be a positive integer up to ${MAX_QUANTITY}` });
  }
  if (orderType === "LIMIT" && !isValidPrice(price)) {
    return res.status(400).json({ error: `price is required for LIMIT orders and must be ${PRICE_RULE}` });
  }
  if (orderType === "STOP_LOSS" && !isAbsent(price) && !isValidPrice(price)) {
    return res.status(400).json({ error: `price must be ${PRICE_RULE}` });
  }
  if (orderType === "STOP_LOSS" && !isValidPrice(stopPrice)) {
    return res.status(400).json({ error: `stopPrice is required for STOP_LOSS orders and must be ${PRICE_RULE}` });
  }

  try {
    const order = await createReservedOrder({
      userId,
      symbol,
      side,
      orderType,
      price: orderType === "MARKET" ? null : price,
      stopPrice: orderType === "STOP_LOSS" ? stopPrice : null,
      quantity,
    });

    await publishOrder({
      id: order.id,
      userId,
      symbol,
      side,
      orderType,
      price: order.price ? Number(order.price) : null,
      stopPrice: order.stop_price ? Number(order.stop_price) : null,
      quantity,
      remainingQuantity: quantity,
    });
    await publishAudit("ORDER_PLACED", { orderId: order.id, userId, symbol, side, orderType, quantity, price });

    res.status(202).json({ order, message: "Order accepted and sent to the matching engine" });
  } catch (err) {
    if (err instanceof ReservationError) {
      return res.status(400).json({ error: err.message });
    }
    console.error("[orders] place order error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/", async (req, res) => {
  try {
    const { status } = req.query;
    const params = [req.user.id];
    let sql = `SELECT * FROM orders WHERE user_id = $1`;
    if (status) {
      sql += ` AND status = $2`;
      params.push(status);
    }
    sql += ` ORDER BY created_at DESC LIMIT 200`;
    const result = await pool.query(sql, params);
    res.json({ orders: result.rows });
  } catch (err) {
    console.error("[orders] list orders error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const result = await pool.query(`SELECT * FROM orders WHERE id = $1 AND user_id = $2`, [orderId, req.user.id]);
    const order = result.rows[0];
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (!["OPEN", "PARTIAL", "PENDING"].includes(order.status)) {
      return res.status(400).json({ error: `Cannot cancel order in status ${order.status}` });
    }

    // A cancel is ordered through the same per-symbol stream as placement. Do not
    // update the database or a local heap here: either can otherwise get ahead of
    // the matcher and leave a cancelled order executable.
    await publishOrder({
      type: "CANCEL",
      orderId: order.id,
      symbol: order.symbol,
      side: order.side,
    });
    await publishAudit("ORDER_CANCEL_REQUESTED", { orderId, userId: req.user.id });

    res.status(202).json({ message: "Cancellation accepted and sent to the matching engine" });
  } catch (err) {
    console.error("[orders] cancel order error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/book/:symbol", (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  const book = getOrderBook(symbol);
  res.json(book.snapshot(20));
});

export default router;

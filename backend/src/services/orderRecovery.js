import { pool } from "../db.js";
import { publishOrder } from "../kafka/client.js";
import { getOrderBook } from "../matchingEngine/orderBook.js";
import { BOT_LOGIN } from "./marketMaker.js";
import { multiplyUnits, toUnits } from "./money.js";

/**
 * The order book lives in memory, so a restart empties it while the orders in it stay
 * open in the database with their cash or shares reserved. Recovery finds open orders
 * the book does not hold and hands them back to the matching engine.
 *
 * It only publishes the order's id. The engine handles that message in the same stream
 * as new orders and cancels, and re-reads the order then, so it never acts on old data.
 */
const LIVE = new Set(["OPEN", "PARTIAL", "PENDING"]);
const SWEEP_MS = 60_000;
const SWEEP_MIN_AGE_SECONDS = 30; // leaves alone orders that are still on their way to the engine

/** Asks the engine to restore every open order missing from its book, oldest first. */
export async function publishLostOrders(minAgeSeconds = 0) {
  // The market maker withdraws and replaces its own quotes after a restart.
  const { rows } = await pool.query(
    `SELECT o.id, o.symbol FROM orders o JOIN users u ON u.id = o.user_id
     WHERE o.status IN ('OPEN', 'PARTIAL', 'PENDING') AND u.email <> $1
       AND o.updated_at <= now() - make_interval(secs => $2)
     ORDER BY o.id`,
    [BOT_LOGIN, minAgeSeconds]
  );
  // Oldest first keeps time priority: at equal prices the earlier order still trades first.
  const lost = rows.filter((order) => !getOrderBook(order.symbol).has(order.id));
  for (const { id, symbol } of lost) await publishOrder({ type: "RESTORE", orderId: id, symbol });
  return lost.length;
}

/** Why an open order must be cancelled instead of returned to the book, or null if it is fine. */
export function reasonToCancel(order) {
  if (order.order_type === "MARKET") return "a market order must not run late, at a different price";
  if (order.order_type === "STOP_LOSS" && order.status !== "PENDING") return "it had already been triggered";
  if (order.side === "SELL") {
    return order.reserved_quantity < order.remaining_quantity ? "its shares are not reserved" : null;
  }
  const price = toUnits(order.price);
  if (price === null) return "it has no valid price";
  // An order without its reservation can never settle and would block the front of the book.
  return toUnits(order.reserved_cash) < multiplyUnits(price, order.remaining_quantity)
    ? "its cash is not reserved"
    : null;
}

/** Runs inside the engine's message stream. Returns what happened to the order. */
export async function restoreOrder(engine, { orderId, symbol }) {
  if (getOrderBook(symbol).has(orderId)) return "already in book";
  const { rows } = await pool.query(`SELECT * FROM orders WHERE id = $1`, [orderId]);
  const order = rows[0];
  if (!order || !LIVE.has(order.status)) return "no longer open";

  const reason = reasonToCancel(order);
  if (reason) {
    console.warn(`[recovery] cancelling order ${orderId}: ${reason}`);
    await engine.cancelOrder({ orderId, symbol, side: order.side });
    return "cancelled";
  }

  // Processed like a new order rather than put straight into the book: if it was never
  // matched before the restart, it may trade immediately.
  await engine.processOrder({
    id: order.id,
    userId: order.user_id,
    symbol: order.symbol,
    side: order.side,
    orderType: order.order_type,
    price: order.price === null ? null : Number(order.price),
    stopPrice: order.stop_price === null ? null : Number(order.stop_price),
    quantity: order.quantity,
    remainingQuantity: order.remaining_quantity,
  });
  return "restored";
}

/**
 * Recovers everything at startup, then checks once a minute for orders that got lost
 * while running (for example, saved to the database just as the event bus failed).
 * Returns a function that stops the checks.
 */
export async function startOrderRecovery() {
  const count = await publishLostOrders();
  console.log(`[recovery] ${count} open order(s) handed back to the matching engine`);
  const timer = setInterval(async () => {
    try {
      const lost = await publishLostOrders(SWEEP_MIN_AGE_SECONDS);
      if (lost > 0) console.warn(`[recovery] ${lost} lost order(s) handed back to the matching engine`);
    } catch (err) {
      console.error("[recovery] check failed:", err.message);
    }
  }, SWEEP_MS);
  return () => clearInterval(timer);
}

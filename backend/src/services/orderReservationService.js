import { withTransaction } from "../db.js";

const CANCELLABLE = ["OPEN", "PARTIAL", "PENDING"];
const FINAL = new Set(["FILLED", "CANCELLED"]);

export class ReservationError extends Error {}

/**
 * Creates an order and reserves the buying power or inventory it needs in one
 * database transaction. Reservations make concurrently placed orders compete for
 * the same available balance/shares rather than each passing an independent read.
 */
export async function createReservedOrder({ userId, symbol, side, orderType, price, stopPrice, quantity }) {
  return withTransaction(async (client) => {
    let reservedCash = 0;
    let reservedQuantity = 0;

    if (side === "BUY") {
      if (orderType !== "LIMIT") {
        throw new ReservationError("Buy market and stop-loss orders require a maximum spend price");
      }
      reservedCash = Number(price) * quantity;
      const result = await client.query(
        `UPDATE users
         SET reserved_balance = reserved_balance + $1
         WHERE id = $2 AND balance - reserved_balance >= $1
         RETURNING id`,
        [reservedCash, userId]
      );
      if (result.rowCount !== 1) throw new ReservationError("Insufficient available balance");
    } else {
      reservedQuantity = quantity;
      const result = await client.query(
        `UPDATE portfolio_positions
         SET reserved_shares = reserved_shares + $1
         WHERE user_id = $2 AND symbol = $3 AND shares - reserved_shares >= $1
         RETURNING user_id`,
        [reservedQuantity, userId, symbol]
      );
      if (result.rowCount !== 1) throw new ReservationError("Insufficient available shares");
    }

    const result = await client.query(
      `INSERT INTO orders
         (user_id, symbol, side, order_type, price, stop_price, quantity, remaining_quantity,
          reserved_cash, reserved_quantity, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8, $9, $10)
       RETURNING *`,
      [
        userId,
        symbol,
        side,
        orderType,
        orderType === "MARKET" ? null : price,
        orderType === "STOP_LOSS" ? stopPrice : null,
        quantity,
        reservedCash,
        reservedQuantity,
        orderType === "STOP_LOSS" ? "PENDING" : "OPEN",
      ]
    );
    return result.rows[0];
  });
}

async function releaseReservation(client, order) {
  if (Number(order.reserved_cash) > 0) {
    await client.query(
      `UPDATE users
       SET reserved_balance = GREATEST(0, reserved_balance - $1)
       WHERE id = $2`,
      [order.reserved_cash, order.user_id]
    );
  }
  if (Number(order.reserved_quantity) > 0) {
    await client.query(
      `UPDATE portfolio_positions
       SET reserved_shares = GREATEST(0, reserved_shares - $1)
       WHERE user_id = $2 AND symbol = $3`,
      [order.reserved_quantity, order.user_id, order.symbol]
    );
  }
  await client.query(
    `UPDATE orders SET reserved_cash = 0, reserved_quantity = 0 WHERE id = $1`,
    [order.id]
  );
}

/** Cancel and release in the same transaction; stale cancel commands are no-ops. */
export async function cancelReservedOrder(orderId) {
  return withTransaction(async (client) => {
    const found = await client.query(`SELECT * FROM orders WHERE id = $1 FOR UPDATE`, [orderId]);
    const order = found.rows[0];
    if (!order || !CANCELLABLE.includes(order.status)) return null;

    await client.query(
      `UPDATE orders SET status = 'CANCELLED', updated_at = now() WHERE id = $1`,
      [orderId]
    );
    await releaseReservation(client, order);
    return { ...order, status: "CANCELLED", reserved_cash: 0, reserved_quantity: 0 };
  });
}

/**
 * Updates order state and returns unused buying power/inventory once an order is
 * terminal. The actual executed amount is consumed by settleReservedTrade first.
 */
export async function updateOrderStateAndRelease({ id, status, remainingQuantity }) {
  return withTransaction(async (client) => {
    const found = await client.query(`SELECT * FROM orders WHERE id = $1 FOR UPDATE`, [id]);
    const order = found.rows[0];
    if (!order) return null;

    await client.query(
      `UPDATE orders SET status = $1, remaining_quantity = $2, updated_at = now() WHERE id = $3`,
      [status, remainingQuantity, id]
    );
    if (FINAL.has(status)) await releaseReservation(client, order);
    return { id, status, remainingQuantity };
  });
}

/** Atomically records a fill, settles cash/shares, and consumes both reservations. */
export async function settleReservedTrade(trade) {
  return withTransaction(async (client) => {
    const orderResult = await client.query(
      `SELECT * FROM orders WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
      [[trade.buyOrderId, trade.sellOrderId]]
    );
    const orders = new Map(orderResult.rows.map((order) => [order.id, order]));
    const buyOrder = orders.get(trade.buyOrderId);
    const sellOrder = orders.get(trade.sellOrderId);
    if (!buyOrder || !sellOrder) throw new ReservationError("Trade references an unknown order");

    const cost = Number(trade.price) * trade.quantity;
    if (Number(buyOrder.reserved_cash) < cost || Number(sellOrder.reserved_quantity) < trade.quantity) {
      throw new ReservationError("Trade exceeds its reserved funds or shares");
    }

    // Lock accounts in a stable order before updating them to reduce deadlock risk.
    await client.query(
      `SELECT id FROM users WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
      [[trade.buyerId, trade.sellerId]]
    );
    await client.query(
      `SELECT user_id FROM portfolio_positions
       WHERE (user_id = $1 OR user_id = $2) AND symbol = $3
       ORDER BY user_id FOR UPDATE`,
      [trade.buyerId, trade.sellerId, trade.symbol]
    );

    const debit = await client.query(
      `UPDATE users
       SET balance = balance - $1, reserved_balance = reserved_balance - $1
       WHERE id = $2 AND balance >= $1 AND reserved_balance >= $1
       RETURNING id`,
      [cost, trade.buyerId]
    );
    if (debit.rowCount !== 1) throw new ReservationError("Buyer no longer has reserved funds");

    await client.query(`UPDATE users SET balance = balance + $1 WHERE id = $2`, [cost, trade.sellerId]);

    const buyerPosition = await client.query(
      `SELECT shares, average_price FROM portfolio_positions WHERE user_id = $1 AND symbol = $2 FOR UPDATE`,
      [trade.buyerId, trade.symbol]
    );
    if (buyerPosition.rowCount === 0) {
      await client.query(
        `INSERT INTO portfolio_positions (user_id, symbol, shares, average_price) VALUES ($1, $2, $3, $4)`,
        [trade.buyerId, trade.symbol, trade.quantity, trade.price]
      );
    } else {
      const current = buyerPosition.rows[0];
      const newShares = Number(current.shares) + trade.quantity;
      const averagePrice = (Number(current.shares) * Number(current.average_price) + cost) / newShares;
      await client.query(
        `UPDATE portfolio_positions SET shares = $1, average_price = $2, last_updated = now()
         WHERE user_id = $3 AND symbol = $4`,
        [newShares, averagePrice, trade.buyerId, trade.symbol]
      );
    }

    const sellerPosition = await client.query(
      `UPDATE portfolio_positions
       SET shares = shares - $1, reserved_shares = reserved_shares - $1, last_updated = now()
       WHERE user_id = $2 AND symbol = $3 AND shares >= $1 AND reserved_shares >= $1
       RETURNING user_id`,
      [trade.quantity, trade.sellerId, trade.symbol]
    );
    if (sellerPosition.rowCount !== 1) throw new ReservationError("Seller no longer has reserved shares");

    await client.query(`UPDATE orders SET reserved_cash = reserved_cash - $1 WHERE id = $2`, [cost, buyOrder.id]);
    await client.query(`UPDATE orders SET reserved_quantity = reserved_quantity - $1 WHERE id = $2`, [trade.quantity, sellOrder.id]);

    const saved = await client.query(
      `INSERT INTO trades (symbol, buy_order_id, sell_order_id, buyer_id, seller_id, price, quantity, total_value)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [trade.symbol, trade.buyOrderId, trade.sellOrderId, trade.buyerId, trade.sellerId, trade.price, trade.quantity, cost]
    );
    return saved.rows[0];
  });
}

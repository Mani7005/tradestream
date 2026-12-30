import { query, withTransaction } from "../db.js";
import { formatUnits, multiplyUnits, toUnits } from "./money.js";

const CANCELLABLE = ["OPEN", "PARTIAL", "PENDING"];
const FINAL = new Set(["FILLED", "CANCELLED"]);

export class ReservationError extends Error {}

// Money stored in or headed for a NUMERIC(18, 4) column, as exact units. Values
// that are not exact decimals are refused rather than rounded.
function moneyUnits(value, what) {
  const units = toUnits(value);
  if (units === null) throw new ReservationError(`${what} is not an exact decimal amount`);
  return units;
}

function positivePriceUnits(value, what) {
  const units = moneyUnits(value, what);
  if (units <= 0n) throw new ReservationError(`${what} must be greater than zero`);
  return units;
}

/**
 * Creates an order and reserves the buying power or inventory it needs in one
 * database transaction. Reservations make concurrently placed orders compete for
 * the same available balance/shares rather than each passing an independent read.
 */
export async function createReservedOrder({ userId, symbol, side, orderType, price, stopPrice, quantity }) {
  return withTransaction(async (client) => {
    let reservedCash = 0n;
    let reservedQuantity = 0;
    if (!Number.isInteger(quantity) || quantity <= 0) throw new ReservationError("Quantity must be a positive integer");
    const limitPrice = price === null || price === undefined ? null : formatUnits(positivePriceUnits(price, "Price"));
    const triggerPrice =
      stopPrice === null || stopPrice === undefined ? null : formatUnits(positivePriceUnits(stopPrice, "Stop price"));

    if (side === "BUY") {
      if (orderType !== "LIMIT") {
        throw new ReservationError("Buy market and stop-loss orders require a maximum spend price");
      }
      if (limitPrice === null) throw new ReservationError("Buy orders require a limit price");
      reservedCash = multiplyUnits(toUnits(limitPrice), quantity);
      const result = await client.query(
        `UPDATE users
         SET reserved_balance = reserved_balance + $1
         WHERE id = $2 AND balance - reserved_balance >= $1
         RETURNING id`,
        [formatUnits(reservedCash), userId]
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
        orderType === "MARKET" ? null : limitPrice,
        orderType === "STOP_LOSS" ? triggerPrice : null,
        quantity,
        formatUnits(reservedCash),
        reservedQuantity,
        orderType === "STOP_LOSS" ? "PENDING" : "OPEN",
      ]
    );
    return result.rows[0];
  });
}

async function releaseReservation(client, order) {
  if (moneyUnits(order.reserved_cash, `Order ${order.id} reserved cash`) > 0n) {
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
    return { id, userId: order.user_id, status, remainingQuantity };
  });
}

/** Persisted fill state that the matching engine reconciles its in-memory book against. */
export async function getOrderFillState(orderId) {
  const result = await query(`SELECT status, remaining_quantity FROM orders WHERE id = $1`, [orderId]);
  const order = result.rows[0];
  return order ? { status: order.status, remainingQuantity: order.remaining_quantity } : null;
}

/**
 * Persists one side of a fill: remaining quantity, status and the consumed part of
 * the reservation. Once the order is fully filled, whatever it still has reserved
 * (e.g. a buy that executed below its limit) is released in the same transaction.
 */
async function recordFill(client, order, quantity, consumedCash, consumedQuantity) {
  const remaining = order.remaining_quantity - quantity;
  const result = await client.query(
    `UPDATE orders
     SET remaining_quantity = $1, status = $2,
         reserved_cash = reserved_cash - $3, reserved_quantity = reserved_quantity - $4,
         updated_at = now()
     WHERE id = $5
     RETURNING *`,
    [remaining, remaining === 0 ? "FILLED" : "PARTIAL", consumedCash, consumedQuantity, order.id]
  );
  if (remaining === 0) await releaseReservation(client, result.rows[0]);
}

/**
 * Atomically records a fill, settles cash/shares, consumes both reservations and
 * updates both orders' remaining quantity and status. Idempotent per execution: the
 * result carries `duplicate: true` when this buy/sell pair has already settled.
 */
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

    // A buy/sell pair matches at most once: after a fill, one of the two orders is
    // exhausted or leaves the book. With both order rows locked, an existing trade for
    // the pair means this execution already committed (a retried or redelivered fill).
    const existing = await client.query(
      `SELECT * FROM trades WHERE buyer_id = $1 AND buy_order_id = $2 AND sell_order_id = $3`,
      [trade.buyerId, trade.buyOrderId, trade.sellOrderId]
    );
    if (existing.rowCount > 0) return { ...existing.rows[0], duplicate: true };

    for (const order of [buyOrder, sellOrder]) {
      if (!CANCELLABLE.includes(order.status) || order.remaining_quantity < trade.quantity) {
        throw new ReservationError(
          `Order ${order.id} cannot fill ${trade.quantity} (status ${order.status}, remaining ${order.remaining_quantity})`
        );
      }
    }

    if (!Number.isInteger(trade.quantity) || trade.quantity <= 0) {
      throw new ReservationError(`Trade quantity ${trade.quantity} is not a positive integer`);
    }
    // Exact decimal amounts: a float product such as 100.01 * 3 = 300.03000000000003
    // would exceed the exactly reserved 300.0300 and fail a valid fill.
    const priceUnits = positivePriceUnits(trade.price, "Trade price");
    const costUnits = multiplyUnits(priceUnits, trade.quantity);
    const price = formatUnits(priceUnits);
    const cost = formatUnits(costUnits);
    if (
      moneyUnits(buyOrder.reserved_cash, `Order ${buyOrder.id} reserved cash`) < costUnits ||
      sellOrder.reserved_quantity < trade.quantity
    ) {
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
        [trade.buyerId, trade.symbol, trade.quantity, price]
      );
    } else {
      // Weighted average cost in NUMERIC; only this division rounds, to the
      // column's four decimals. It does not affect any reservation.
      await client.query(
        `UPDATE portfolio_positions
         SET average_price = (shares * average_price + $1::numeric) / (shares + $2::int),
             shares = shares + $2::int, last_updated = now()
         WHERE user_id = $3 AND symbol = $4`,
        [cost, trade.quantity, trade.buyerId, trade.symbol]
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

    await recordFill(client, buyOrder, trade.quantity, cost, 0);
    await recordFill(client, sellOrder, trade.quantity, 0, trade.quantity);

    const saved = await client.query(
      `INSERT INTO trades (symbol, buy_order_id, sell_order_id, buyer_id, seller_id, price, quantity, total_value)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [trade.symbol, trade.buyOrderId, trade.sellOrderId, trade.buyerId, trade.sellerId, price, trade.quantity, cost]
    );
    return saved.rows[0];
  });
}

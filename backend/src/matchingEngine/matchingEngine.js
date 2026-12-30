import { getOrderBook } from "./orderBook.js";
import { getLatestPrice, setLatestPrice, cacheOrderBookSnapshot } from "../redisClient.js";

const LIVE_STATUSES = new Set(["OPEN", "PARTIAL", "PENDING"]);

/**
 * MatchingEngine consumes incoming orders (from Kafka) and matches them against the
 * resting order book using price-time priority, exactly how a real exchange works:
 *
 *   - BUY orders rest in a max-heap keyed on price (highest price = best bid)
 *   - SELL orders rest in a min-heap keyed on price (lowest price = best ask)
 *   - A trade executes whenever bestBid.price >= bestAsk.price
 *   - The execution price is the RESTING order's price (price-time priority: the order
 *     that was already in the book "sets" the price, matching real exchange behavior)
 *   - Partial fills are supported: the larger order's remainder stays in the book
 */
export class MatchingEngine {
  constructor({ onTrade, onBookUpdate, onOrderUpdate, onCancelOrder, getOrderState }) {
    // Settles one fill; throws if it did not commit, and resolves to
    // `{ duplicate: true }` when the same execution had already committed.
    this.onTrade = onTrade; // async (trade) => settlement
    this.onBookUpdate = onBookUpdate; // async (symbol, snapshot) => {}
    this.onOrderUpdate = onOrderUpdate; // async (orderPatch) => {}
    // Atomically changes an eligible order to CANCELLED. It returns false when the
    // order was already filled/cancelled, in which case this command is a no-op.
    this.onCancelOrder = onCancelOrder;
    // Reads an order's persisted { status, remainingQuantity } so the book can be
    // reconciled after a fill whose outcome the engine did not observe.
    this.getOrderState = getOrderState; // async (orderId) => state | null
  }

  /**
   * Cancellation is processed by the same per-symbol command stream as new orders.
   * That gives the engine a single, deterministic ordering between a fill and a
   * cancel, instead of letting the API mutate PostgreSQL independently of the book.
   */
  async cancelOrder({ orderId, symbol, side }) {
    const cancelled = await this.onCancelOrder(orderId);
    if (!cancelled) return false;

    const book = getOrderBook(symbol);
    book.cancelOrder(orderId, side);
    // Stop orders do not live in either heap, so they must be removed explicitly.
    book.stopOrders = book.stopOrders.filter((entry) => entry.order.id !== orderId);

    const snapshot = book.snapshot();
    await cacheOrderBookSnapshot(symbol, snapshot);
    await this.onBookUpdate(symbol, snapshot);
    return true;
  }

  async processOrder(order) {
    // order: { id, userId, symbol, side, orderType, price, stopPrice, quantity, remainingQuantity }
    const book = getOrderBook(order.symbol);

    if (order.orderType === "STOP_LOSS") {
      book.stopOrders.push({ order });
      return { triggeredTrades: [] };
    }

    if (order.orderType === "MARKET") {
      // Market orders take whatever price is on the opposite side of the book.
      // If the book is empty, fall back to last known price (or reject).
      const oppositeBest = order.side === "BUY" ? book.bestAsk() : book.bestBid();
      if (!oppositeBest) {
        const lastPrice = await getLatestPrice(order.symbol);
        if (!lastPrice) {
          // No liquidity and no reference price: cannot fill a market order.
          await this.onOrderUpdate({ id: order.id, status: "CANCELLED", remainingQuantity: order.remainingQuantity });
          return { triggeredTrades: [] };
        }
        order.price = Number(lastPrice);
      } else {
        order.price = oppositeBest.price;
      }
    }

    const { trades, halted } = await this._match(order, book);

    // Whatever remains (limit orders, or market orders if liquidity ran out) rests in the book.
    if (!halted && order.remainingQuantity > 0 && order.orderType !== "MARKET") {
      book.addRestingOrder(order);
    }

    const snapshot = book.snapshot();
    await cacheOrderBookSnapshot(order.symbol, snapshot);
    await this.onBookUpdate(order.symbol, snapshot);

    if (trades.length > 0) {
      const lastTradePrice = trades[trades.length - 1].price;
      await setLatestPrice(order.symbol, lastTradePrice);
      await this._checkStopOrders(book, lastTradePrice);
    }

    return { triggeredTrades: trades };
  }

  async _match(incomingOrder, book) {
    const trades = [];
    const isBuy = incomingOrder.side === "BUY";
    const oppositeHeap = isBuy ? book.sellHeap : book.buyHeap;

    while (incomingOrder.remainingQuantity > 0 && !oppositeHeap.isEmpty()) {
      const resting = oppositeHeap.peek();

      const crosses = isBuy
        ? incomingOrder.price >= resting.price || incomingOrder.orderType === "MARKET"
        : incomingOrder.price <= resting.price || incomingOrder.orderType === "MARKET";

      if (!crosses) break;

      const fillQty = Math.min(incomingOrder.remainingQuantity, resting.quantity);
      const executionPrice = resting.price; // resting order sets the price

      const trade = {
        symbol: incomingOrder.symbol,
        price: executionPrice,
        quantity: fillQty,
        buyOrderId: isBuy ? incomingOrder.id : resting.id,
        sellOrderId: isBuy ? resting.id : incomingOrder.id,
        buyerId: isBuy ? incomingOrder.userId : resting.userId,
        sellerId: isBuy ? resting.userId : incomingOrder.userId,
      };

      // Settle first: the book only changes for fills the database has committed.
      let settlement;
      try {
        settlement = await this.onTrade(trade);
      } catch (err) {
        await this._haltAfterUnsettledFill(incomingOrder, resting, oppositeHeap, trade, err);
        return { trades, halted: true };
      }
      if (settlement?.duplicate) {
        await this._haltAfterUnsettledFill(incomingOrder, resting, oppositeHeap, trade, null);
        return { trades, halted: true };
      }

      trades.push(trade);
      incomingOrder.remainingQuantity -= fillQty;
      resting.quantity -= fillQty;

      // Settlement already persisted both orders' state; these updates only
      // broadcast it and release reservations again, which is idempotent.
      if (resting.quantity === 0) {
        oppositeHeap.pop();
        await this._notifyOrderUpdate({ id: resting.id, status: "FILLED", remainingQuantity: 0 });
      } else {
        // Mutate heap top in place then re-heapify down since quantity shrank
        // (price didn't change so heap order is still valid).
        await this._notifyOrderUpdate({ id: resting.id, status: "PARTIAL", remainingQuantity: resting.quantity });
      }
    }

    const incomingStatus =
      incomingOrder.remainingQuantity === 0
        ? "FILLED"
        : incomingOrder.remainingQuantity < incomingOrder.quantity
        ? "PARTIAL"
        : "OPEN";

    await this._notifyOrderUpdate({
      id: incomingOrder.id,
      status: incomingOrder.orderType === "MARKET" && incomingOrder.remainingQuantity > 0 ? "CANCELLED" : incomingStatus,
      remainingQuantity: incomingOrder.remainingQuantity,
    });

    return { trades, halted: false };
  }

  /**
   * A fill failed to settle, or had already settled earlier (`err` is null). Neither
   * order's in-memory quantity was changed for it, but the database may have committed
   * it anyway (an error after COMMIT, a redelivered order), so both orders are re-read.
   *
   * The incoming order stops matching: retrying the same counterparty could fail
   * forever, and resting it could cross the book. Its unfilled remainder is cancelled,
   * releasing its reservation, as for a market order that runs out of liquidity.
   */
  async _haltAfterUnsettledFill(incomingOrder, resting, heap, trade, err) {
    const [restingState, incomingState] = await Promise.all([
      this._readOrderState(resting.id),
      this._readOrderState(incomingOrder.id),
    ]);

    if (restingState) {
      if (LIVE_STATUSES.has(restingState.status) && restingState.remainingQuantity > 0) {
        resting.quantity = restingState.remainingQuantity;
      } else {
        heap.remove((entry) => entry.id === resting.id);
      }
    }

    const outcome = err ? "failed to settle" : "had already settled";
    if (!incomingState) {
      // Without the persisted state the remainder cannot be released safely. The
      // order keeps its reservation and stays out of the book until reconciled.
      console.error(
        `[matching-engine] fill ${trade.buyOrderId}/${trade.sellOrderId} ${outcome}; ` +
          `order ${incomingOrder.id} could not be reconciled and needs manual review`,
        err ?? ""
      );
      return;
    }

    incomingOrder.remainingQuantity = incomingState.remainingQuantity;
    const log = err ? console.error : console.warn;
    log(
      `[matching-engine] fill ${trade.buyOrderId}/${trade.sellOrderId} ${outcome}; ` +
        `order ${incomingOrder.id} stopped with ${incomingState.remainingQuantity} unfilled`,
      err ?? ""
    );
    if (LIVE_STATUSES.has(incomingState.status) && incomingState.remainingQuantity > 0) {
      await this._notifyOrderUpdate({
        id: incomingOrder.id,
        status: "CANCELLED",
        remainingQuantity: incomingState.remainingQuantity,
      });
    }
  }

  async _readOrderState(orderId) {
    if (!this.getOrderState) return null;
    try {
      return await this.getOrderState(orderId);
    } catch (err) {
      console.error(`[matching-engine] could not read state of order ${orderId}:`, err.message);
      return null;
    }
  }

  // A failed status update must not abort matching once fills have committed; the
  // order is logged for reconciliation instead.
  async _notifyOrderUpdate(patch) {
    try {
      await this.onOrderUpdate(patch);
    } catch (err) {
      console.error(`[matching-engine] order ${patch.id} update to ${patch.status} failed:`, err);
    }
  }

  /** Stop-loss orders convert into market orders once the trade price crosses the trigger. */
  async _checkStopOrders(book, lastPrice) {
    const triggered = [];
    const stillWaiting = [];
    for (const entry of book.stopOrders) {
      const { order } = entry;
      const isTriggered =
        (order.side === "SELL" && lastPrice <= order.stopPrice) ||
        (order.side === "BUY" && lastPrice >= order.stopPrice);
      (isTriggered ? triggered : stillWaiting).push(entry);
    }

    // Disarm every triggered stop before executing any of them. Their fills print
    // trades that re-enter this method; a stop still in book.stopOrders would be
    // triggered again and sell its quantity a second time.
    book.stopOrders = stillWaiting;

    for (const { order } of triggered) {
      try {
        await this.processOrder({ ...order, orderType: "MARKET" });
      } catch (err) {
        // Settlement failures are handled inside _match; this is anything else.
        // Not re-armed: some of its fills may already be settled, and retrying
        // could execute them twice.
        console.error(`[matching-engine] triggered stop order ${order.id} failed to execute:`, err);
      }
    }
  }
}

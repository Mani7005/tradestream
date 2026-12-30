import { createConsumer, TOPICS, publishTrade, publishAudit, USE_KAFKA } from "./client.js";
import { publishUpdate } from "./liveUpdates.js";
import { localBus } from "./localBus.js";
import { MatchingEngine } from "../matchingEngine/matchingEngine.js";
import { getOrderBook } from "../matchingEngine/orderBook.js";
import { restoreOrder } from "../services/orderRecovery.js";
import {
  cancelReservedOrder,
  getOrderFillState,
  settleReservedTrade,
  updateOrderStateAndRelease,
} from "../services/orderReservationService.js";

/**
 * Starts the consumer that owns the matching engine. In a real exchange this would be
 * sharded by symbol; here a single consumer instance processes the `orders` topic in
 * order, which is sufficient for a simulator and keeps matching deterministic.
 *
 * Transparently runs against either a real Kafka topic (when KAFKA_BROKERS is set) or
 * the in-process localBus fallback (free-tier deployments without a managed broker).
 * The matching engine itself doesn't know or care which transport delivered the order.
 * What users should see goes out as live updates; see liveUpdates.js.
 */
export async function startMatchingConsumer() {
  const engine = new MatchingEngine({
    onTrade: async (trade) => {
      const savedTrade = await settleReservedTrade(trade);
      if (savedTrade.duplicate) return savedTrade;

      // The fill is committed at this point. A failure to publish or broadcast it
      // must not be reported to the engine as a failed settlement.
      try {
        await publishTrade(trade);
        await publishAudit("TRADE_EXECUTED", trade);

        await publishUpdate(`market:${trade.symbol}`, "trade", savedTrade);
        await publishUpdate(`portfolio:${trade.buyerId}`, "portfolio:update", { reason: "trade" });
        await publishUpdate(`portfolio:${trade.sellerId}`, "portfolio:update", { reason: "trade" });
      } catch (err) {
        console.error(`[matching-engine] trade ${savedTrade.id} settled but could not be published:`, err);
      }
      return savedTrade;
    },
    getOrderState: getOrderFillState,
    onBookUpdate: async (symbol, snapshot) => {
      await publishUpdate(`market:${symbol}`, "orderbook:update", snapshot);
    },
    onOrderUpdate: async (patch) => {
      const updated = await updateOrderStateAndRelease(patch);
      // Only the order's owner needs this: every open Trade page reloads its orders on it.
      if (updated) await publishUpdate(`portfolio:${updated.userId}`, "order:update", updated);
    },
    onCancelOrder: async (orderId) => {
      const order = await cancelReservedOrder(orderId);
      if (!order) return false;
      await publishUpdate(`portfolio:${order.user_id}`, "order:update", {
        id: order.id,
        status: "CANCELLED",
        remainingQuantity: order.remaining_quantity,
      });
      return true;
    },
  });

  async function handle(message) {
    if (message.type === "CANCEL") return engine.cancelOrder(message);
    if (message.type === "RESTORE") return restoreOrder(engine, message);
    // Kafka can deliver an order that recovery has already restored from the database.
    if (getOrderBook(message.symbol).has(message.id)) return;
    return engine.processOrder(message);
  }

  if (!USE_KAFKA) {
    localBus.subscribe(TOPICS.ORDERS, async (order) => {
      try {
        await handle(order);
      } catch (err) {
        console.error("[matching-engine] failed to process order:", err);
      }
    });
    console.log("[event-bus] matching engine subscribed via in-process bus");
    return null;
  }

  const consumer = createConsumer("matching-engine-group");
  await consumer.connect();
  await consumer.subscribe({ topic: TOPICS.ORDERS, fromBeginning: false });

  await consumer.run({
    eachMessage: async ({ message }) => {
      try {
        await handle(JSON.parse(message.value.toString()));
      } catch (err) {
        console.error("[matching-engine] failed to process order:", err);
      }
    },
  });

  console.log("[kafka] matching engine consumer running");
  return consumer;
}

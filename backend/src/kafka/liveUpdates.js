import { randomUUID } from "node:crypto";
import { createConsumer, producer, TOPICS, USE_KAFKA } from "./client.js";
import { localBus } from "./localBus.js";

/**
 * Carries live updates from the matching engine to the API, which holds the browser
 * connections. The engine only says who an update is for; it never touches a socket,
 * so it does not have to run in the same program as the API.
 *
 * `room` is the Socket.IO room to send to, such as "market:AAPL" or "portfolio:7".
 */
export async function publishUpdate(room, event, data) {
  const update = { room, event, data };
  try {
    if (!USE_KAFKA) return localBus.publish(TOPICS.UPDATES, update);
    // Messages with the same key stay in order, so an old order book cannot replace a newer one.
    await producer.send({ topic: TOPICS.UPDATES, messages: [{ key: room, value: JSON.stringify(update) }] });
  } catch (err) {
    // The trade or order is already saved. A missed screen update must not stop matching.
    console.error(`[live-updates] could not publish ${event}:`, err.message);
  }
}

/** Runs in the API: passes every update on to the browsers it is meant for. */
export async function startLiveUpdates(io) {
  const forward = ({ room, event, data }) => io.to(room).emit(event, data);

  if (!USE_KAFKA) {
    localBus.subscribe(TOPICS.UPDATES, forward);
    return null;
  }

  // Kafka shares messages out within a group. Each copy of the API has its own browsers and
  // needs every update, so each one joins a group of its own.
  const consumer = createConsumer(`live-updates-${randomUUID()}`);
  await consumer.connect();
  await consumer.subscribe({ topic: TOPICS.UPDATES, fromBeginning: false });
  await consumer.run({
    eachMessage: async ({ message }) => {
      try {
        forward(JSON.parse(message.value.toString()));
      } catch (err) {
        console.error("[live-updates] skipped an unreadable update:", err.message);
      }
    },
  });
  return consumer;
}

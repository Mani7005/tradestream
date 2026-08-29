import { EventEmitter } from "events";

/**
 * Minimal in-process pub/sub that mirrors the small slice of the Kafka API this app
 * uses (publish a message to a topic, subscribe a handler to a topic). Used as a free,
 * zero-infrastructure fallback for deployments where a managed Kafka broker isn't
 * configured (e.g. KAFKA_BROKERS is unset). The real KafkaJS producer/consumer path
 * is still the default whenever KAFKA_BROKERS is set, so local dev / the Docker
 * Compose stack continues to exercise real Kafka.
 */
class LocalBus extends EventEmitter {
  constructor() {
    super();
    this.queues = new Map();
  }

  publish(topic, message) {
    // Process a topic serially. The orders topic is the local equivalent of a
    // single Kafka partition: a cancel must not overtake the order it cancels.
    const queue = this.queues.get(topic) || [];
    queue.push(message);
    this.queues.set(topic, queue);
    if (queue.length === 1) queueMicrotask(() => this._drain(topic));
  }

  async _drain(topic) {
    const queue = this.queues.get(topic);
    while (queue?.length) {
      const message = queue[0];
      const handlers = this.listeners(topic);
      await Promise.all(handlers.map((handler) => Promise.resolve(handler(message))));
      queue.shift();
    }
    this.queues.delete(topic);
  }

  subscribe(topic, handler) {
    this.on(topic, async (message) => {
      try {
        await handler(message);
      } catch (err) {
        console.error(`[local-bus] handler error on topic "${topic}":`, err);
      }
    });
  }
}

export const localBus = new LocalBus();

import Redis from "ioredis";

export const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379", {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  lazyConnect: true,
  retryStrategy(times) {
    console.warn(`[redis] reconnect attempt ${times}`);
    return Math.min(times * 500, 5000);
  },
});

redis.on("connect", () => {
  console.log("[redis] connected");
});

redis.on("ready", () => {
  console.log("[redis] ready");
});

redis.on("error", (err) => {
  console.error("[redis] connection error:", err.message);
});

export async function setLatestPrice(symbol, price) {
  await redis.set(`price:${symbol}`, price);
  await redis.zadd("active_symbols", Date.now(), symbol);
}

export async function getLatestPrice(symbol) {
  return redis.get(`price:${symbol}`);
}

export async function cacheOrderBookSnapshot(symbol, snapshot) {
  await redis.set(`orderbook:${symbol}`, JSON.stringify(snapshot));
}

export async function getOrderBookSnapshot(symbol) {
  const raw = await redis.get(`orderbook:${symbol}`);
  return raw ? JSON.parse(raw) : null;
}

export async function cacheJson(key, value, ttlSeconds) {
  await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
}

export async function getCachedJson(key) {
  const raw = await redis.get(key);
  return raw ? JSON.parse(raw) : null;
}

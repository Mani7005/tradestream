import Redis from "ioredis";

// ────────────────────────────────────────────────────────────────────────────
// In-memory fallback cache. Used when Redis is unavailable (e.g. free-tier
// deploys without a managed Redis instance).  It mirrors the tiny slice of
// the Redis API this app actually uses (SET/GET, ZADD, SET-with-EX).
// ────────────────────────────────────────────────────────────────────────────
const memoryStore = new Map();

function memSet(key, value, ttlSeconds) {
  memoryStore.set(key, { value, expires: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null });
}
function memGet(key) {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expires && Date.now() > entry.expires) { memoryStore.delete(key); return null; }
  return entry.value;
}

// ────────────────────────────────────────────────────────────────────────────
// Redis connection — gracefully degrades to in-memory when unreachable.
// ────────────────────────────────────────────────────────────────────────────
let redisReady = false;
let redis = null;

const REDIS_URL = process.env.REDIS_URL;

if (REDIS_URL) {
  redis = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 3,          // fail fast instead of hanging forever
    enableReadyCheck: true,
    lazyConnect: true,
    connectTimeout: 5000,
    commandTimeout: 3000,
    retryStrategy(times) {
      if (times > 10) {
        console.warn("[redis] giving up reconnection after 10 attempts — using in-memory fallback");
        return null;                  // stop retrying
      }
      console.warn(`[redis] reconnect attempt ${times}`);
      return Math.min(times * 500, 5000);
    },
  });

  redis.on("connect", () => { console.log("[redis] connected"); });
  redis.on("ready", () => { redisReady = true; console.log("[redis] ready"); });
  redis.on("close", () => { redisReady = false; });
  redis.on("error", (err) => {
    redisReady = false;
    console.error("[redis] connection error:", err.message);
  });

  // Kick off the connection attempt (non-blocking).
  redis.connect().catch(() => {});
} else {
  console.warn("[redis] REDIS_URL not set — using in-memory cache (fine for demos, not for production)");
}

// ────────────────────────────────────────────────────────────────────────────
// Safe wrappers — each call tries Redis first, falls back to memory cache.
// ────────────────────────────────────────────────────────────────────────────
async function safeRedisOp(fn, fallback) {
  if (redisReady && redis) {
    try {
      return await fn();
    } catch (err) {
      console.warn("[redis] operation failed, falling back to memory:", err.message);
    }
  }
  return fallback();
}

export async function setLatestPrice(symbol, price) {
  return safeRedisOp(
    async () => {
      await redis.set(`price:${symbol}`, price);
      await redis.zadd("active_symbols", Date.now(), symbol);
    },
    () => { memSet(`price:${symbol}`, String(price)); }
  );
}

export async function getLatestPrice(symbol) {
  return safeRedisOp(
    () => redis.get(`price:${symbol}`),
    () => memGet(`price:${symbol}`)
  );
}

export async function cacheOrderBookSnapshot(symbol, snapshot) {
  return safeRedisOp(
    () => redis.set(`orderbook:${symbol}`, JSON.stringify(snapshot)),
    () => { memSet(`orderbook:${symbol}`, JSON.stringify(snapshot)); }
  );
}

export async function getOrderBookSnapshot(symbol) {
  return safeRedisOp(
    async () => { const raw = await redis.get(`orderbook:${symbol}`); return raw ? JSON.parse(raw) : null; },
    () => { const raw = memGet(`orderbook:${symbol}`); return raw ? JSON.parse(raw) : null; }
  );
}

export async function cacheJson(key, value, ttlSeconds) {
  return safeRedisOp(
    () => redis.set(key, JSON.stringify(value), "EX", ttlSeconds),
    () => { memSet(key, JSON.stringify(value), ttlSeconds); }
  );
}

export async function getCachedJson(key) {
  return safeRedisOp(
    async () => { const raw = await redis.get(key); return raw ? JSON.parse(raw) : null; },
    () => { const raw = memGet(key); return raw ? JSON.parse(raw) : null; }
  );
}

export { redis };

import { pool } from "../db.js";
import { publishOrder } from "../kafka/client.js";
import { createReservedOrder } from "./orderReservationService.js";
import { SYMBOLS, getReferencePrice } from "./marketDataService.js";

/**
 * Market maker: a built-in trader that always offers to buy slightly below and sell
 * slightly above the market price, so a user's order has someone to trade with.
 *
 * Its orders take the same path as everyone else's (reservation, event bus, matching
 * engine, settlement). Only its funding is special: this is a paper-trading exchange,
 * so the bot is where shares first come from.
 */

// Not an email address, so nobody can sign up as it; "!" is not a bcrypt hash, so no
// password can ever log in to it.
export const BOT_LOGIN = "market-maker";
const DISABLED_PASSWORD = "!";

const BOT_CASH = 1_000_000_000;
const BOT_SHARES = 10_000_000;

const QUOTE_SIZE = 1000; // shares offered on each side
const HALF_SPREAD = 0.001; // quotes sit 0.1% either side of the market price
const REQUOTE_MOVE = 0.0005; // re-quote once the market has moved 0.05%
const HOUSEKEEPING_MS = 10 * 60_000;
const LIVE = new Set(["OPEN", "PARTIAL"]);

/** Bid and ask around a market price, on the exchange's 0.01 tick and never crossed. */
export function quotePrices(marketPrice) {
  const bidCents = Math.max(1, Math.round(marketPrice * (1 - HALF_SPREAD) * 100));
  const askCents = Math.max(bidCents + 1, Math.round(marketPrice * (1 + HALF_SPREAD) * 100));
  return { bid: bidCents / 100, ask: askCents / 100 };
}

/** Creates the bot's account if needed and tops its cash and shares back up. */
export async function fundBot(db = pool) {
  const { rows } = await db.query(
    `INSERT INTO users (name, email, password_hash, balance) VALUES ('Market Maker', $1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET balance = GREATEST(users.balance, EXCLUDED.balance)
     RETURNING id`,
    [BOT_LOGIN, DISABLED_PASSWORD, BOT_CASH]
  );
  const botId = rows[0].id;
  for (const symbol of SYMBOLS) {
    await db.query(
      `INSERT INTO portfolio_positions (user_id, symbol, shares) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, symbol)
       DO UPDATE SET shares = GREATEST(portfolio_positions.shares, EXCLUDED.shares)`,
      [botId, symbol, BOT_SHARES]
    );
  }
  return botId;
}

/** Deletes the bot's old quotes that never traded; otherwise re-quoting grows the table forever. */
export async function purgeOldQuotes(botId, db = pool) {
  const result = await db.query(
    `DELETE FROM orders
     WHERE user_id = $1 AND status = 'CANCELLED' AND remaining_quantity = quantity
       AND updated_at < now() - interval '10 minutes'`,
    [botId]
  );
  return result.rowCount;
}

export class MarketMaker {
  constructor({ botId, db = pool, createOrder = createReservedOrder, publish = publishOrder, marketPrice = getReferencePrice }) {
    this.botId = botId;
    this.db = db;
    this.createOrder = createOrder;
    this.publish = publish;
    this.marketPrice = marketPrice;
    // symbol -> { price, complete, orders: [{ id, side }] }
    this.quotes = new Map();
  }

  /**
   * Cancels quotes left over from before a restart. They go through the event bus like
   * any other cancel, so they are handled before the new quotes published after them.
   */
  async cancelLeftovers() {
    const { rows } = await this.db.query(
      `SELECT id, symbol, side FROM orders WHERE user_id = $1 AND status IN ('OPEN', 'PARTIAL', 'PENDING')`,
      [this.botId]
    );
    for (const order of rows) await this._cancel(order.symbol, order);
  }

  /** One round: re-quotes every symbol whose quotes are missing, out of date or running out. */
  async refresh() {
    const ids = [...this.quotes.values()].flatMap((quote) => quote.orders.map((order) => order.id));
    const { rows } = ids.length
      ? await this.db.query(`SELECT id, status, remaining_quantity FROM orders WHERE id = ANY($1::int[])`, [ids])
      : { rows: [] };
    const states = new Map(rows.map((row) => [row.id, row]));

    for (const symbol of SYMBOLS) {
      try {
        const price = this.marketPrice(symbol);
        if (price && this._needsQuote(this.quotes.get(symbol), price, states)) await this._quote(symbol, price);
      } catch (err) {
        // One symbol's failure must not stop the others; it is retried next round.
        console.error(`[market-maker] could not quote ${symbol}:`, err.message);
      }
    }
  }

  _needsQuote(quote, price, states) {
    if (!quote?.complete) return true;
    if (Math.abs(price - quote.price) >= quote.price * REQUOTE_MOVE) return true;
    return quote.orders.some(({ id }) => {
      const state = states.get(id);
      return !state || !LIVE.has(state.status) || state.remaining_quantity < QUOTE_SIZE / 2;
    });
  }

  async _quote(symbol, price) {
    const quote = this.quotes.get(symbol) ?? { orders: [] };
    this.quotes.set(symbol, quote);
    quote.complete = false;

    // Withdraw both old quotes first, so the bot never trades with itself.
    while (quote.orders.length > 0) {
      await this._cancel(symbol, quote.orders[0]);
      quote.orders.shift();
    }

    const { bid, ask } = quotePrices(price);
    await this._place(symbol, quote, "BUY", bid);
    await this._place(symbol, quote, "SELL", ask);
    quote.price = price;
    quote.complete = true;
  }

  async _place(symbol, quote, side, price) {
    const order = await this.createOrder({
      userId: this.botId,
      symbol,
      side,
      orderType: "LIMIT",
      price,
      stopPrice: null,
      quantity: QUOTE_SIZE,
    });
    // Remembered before publishing: if publishing fails, the next round cancels it.
    quote.orders.push({ id: order.id, side });
    await this.publish({
      id: order.id,
      userId: this.botId,
      symbol,
      side,
      orderType: "LIMIT",
      price,
      stopPrice: null,
      quantity: QUOTE_SIZE,
      remainingQuantity: QUOTE_SIZE,
    });
  }

  _cancel(symbol, { id, side }) {
    return this.publish({ type: "CANCEL", orderId: id, symbol, side });
  }
}

/** Starts quoting in the background. Returns a function that stops it. */
export async function startMarketMaker() {
  if (process.env.MARKET_MAKER_ENABLED === "false") {
    console.log("[market-maker] disabled by MARKET_MAKER_ENABLED=false");
    return () => {};
  }
  const intervalMs = Math.max(1000, Number(process.env.MARKET_MAKER_INTERVAL_MS) || 3000);
  const botId = await fundBot();
  const maker = new MarketMaker({ botId });
  await maker.cancelLeftovers();

  let stopped = false;
  let timer = null;
  let nextHousekeeping = Date.now() + HOUSEKEEPING_MS;

  // Each round schedules the next one, so a slow database can never make rounds overlap.
  const round = async () => {
    try {
      await maker.refresh();
      if (Date.now() >= nextHousekeeping) {
        nextHousekeeping = Date.now() + HOUSEKEEPING_MS;
        await fundBot();
        await purgeOldQuotes(botId);
      }
    } catch (err) {
      console.error("[market-maker] round failed:", err.message);
    }
    if (!stopped) timer = setTimeout(round, intervalMs);
  };
  timer = setTimeout(round, 0);
  console.log(`[market-maker] quoting ${SYMBOLS.join(", ")} every ${intervalMs} ms`);

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

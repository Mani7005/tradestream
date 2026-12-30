// Small trading calculations, kept free of React so they can be tested on their own.

/** The portfolio with one symbol's new market price worked into every total. */
export function applyPrice(portfolio, symbol, price) {
  if (!portfolio?.positions.some((p) => p.symbol === symbol)) return portfolio;
  const positions = portfolio.positions.map((p) => {
    if (p.symbol !== symbol) return p;
    const currentPrice = Number(price);
    const cost = Number(p.average_price) * p.shares;
    const marketValue = currentPrice * p.shares;
    const unrealizedPnl = marketValue - cost;
    return {
      ...p, currentPrice, marketValue, unrealizedPnl,
      unrealizedPnlPct: cost > 0 ? (unrealizedPnl / cost) * 100 : 0,
    };
  });
  const totalMarketValue = positions.reduce((sum, p) => sum + p.marketValue, 0);
  return { ...portfolio, positions, totalMarketValue, netWorth: Number(portfolio.user.balance) + totalMarketValue };
}

/**
 * A limit price just past the best offer, so the order should fill straight away even if
 * the market moves a little. The trade itself still happens at the offer's better price.
 */
export function priceToFillNow(book, side) {
  const best = (side === "BUY" ? book.asks : book.bids)[0]?.price;
  if (!best) return null;
  const cents = side === "BUY" ? Math.ceil(best * 1.001 * 100) : Math.floor(best * 0.999 * 100);
  return (cents / 100).toFixed(2);
}

/** What happened to the order the user just placed, in plain words. */
export function describeOrder({ id, status, quantity, remaining_quantity: left }) {
  switch (status) {
    case "FILLED": return `Order #${id} is complete.`;
    case "PARTIAL": return `Order #${id}: ${quantity - left} of ${quantity} shares done, waiting for the rest.`;
    case "CANCELLED": return `Order #${id} was cancelled.`;
    case "REJECTED": return `Order #${id} was rejected.`;
    default: return `Order #${id} is placed and waiting for a matching price.`;
  }
}

export const COMPANIES = { AAPL: "Apple", MSFT: "Microsoft", NVDA: "Nvidia", TSLA: "Tesla", GOOGL: "Alphabet" };
export const SYMBOLS = Object.keys(COMPANIES);

export const isWaiting = (order) => ["OPEN", "PARTIAL", "PENDING"].includes(order.status);

/** Cash that is not already held for waiting buy orders. */
export const availableCash = (portfolio, orders) =>
  Number(portfolio.user.balance) - orders.filter(isWaiting).reduce((sum, o) => sum + Number(o.reserved_cash), 0);

/** Shares that are not already held for waiting sell orders. */
export function availableShares(portfolio, orders, symbol) {
  const owned = portfolio.positions.find((p) => p.symbol === symbol)?.shares ?? 0;
  const held = orders.filter((o) => o.symbol === symbol && isWaiting(o));
  return owned - held.reduce((sum, o) => sum + Number(o.reserved_quantity), 0);
}

/** Today's move since the previous close, or null when the close is not known. */
export function dayChange(quote) {
  if (!quote?.previousClose) return null;
  const amount = quote.price - quote.previousClose;
  return { amount, percent: (amount / quote.previousClose) * 100 };
}

const newYorkTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23",
});

/** Regular US trading hours: Monday to Friday, 9:30 to 16:00 in New York. */
export function isTradingHours(at = Date.now()) {
  const parts = Object.fromEntries(newYorkTime.formatToParts(at).map(({ type, value }) => [type, value]));
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return !["Sat", "Sun"].includes(parts.weekday) && minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

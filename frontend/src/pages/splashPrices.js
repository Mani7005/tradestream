import { signedPercent } from "../lib/format.js";

// What a front page price card shows, worked out from the server's last 15 minutes of prices.
export function summarizeTicks(ticks) {
  if (!ticks?.length) return null;
  const first = ticks[0].price;
  const { price } = ticks.at(-1);
  const change = signedPercent(((price - first) / first) * 100);
  return {
    price: `$${price.toFixed(2)}`,
    change: ticks.length > 1 ? change : null,
    up: !change.startsWith("-"),
    line: ticks.map((tick) => tick.price),
  };
}

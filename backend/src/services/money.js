// Exact decimal arithmetic for prices and cash. Amounts are BigInt counts of
// 1/10000, the scale of the NUMERIC(18, 4) money columns, so no JavaScript float
// takes part in a reservation or settlement comparison and nothing is rounded.

const SCALE = 4;
const UNIT = 10n ** BigInt(SCALE);
const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

// Order entry rules: a 0.01 tick, so every limit price is a whole number of cents.
export const PRICE_DECIMALS = 2;
export const MAX_PRICE = 1_000_000;
// Keeps price * quantity well inside NUMERIC(18, 4) (at most 10^14 - 1).
export const MAX_QUANTITY = 1_000_000;

/**
 * Parses a decimal string (as pg returns NUMERIC) or a number into units of
 * 1/10000. Returns null for anything that is not an exact decimal with at most
 * `maxDecimals` significant fraction digits: NaN, Infinity, exponent notation,
 * other types, or extra precision. Excess precision is rejected, never rounded.
 */
export function toUnits(value, maxDecimals = SCALE) {
  let text;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    // The shortest round-trip form, e.g. 100.01 -> "100.01", 0.1 + 0.2 -> "0.30000000000000004".
    text = String(value);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    return null;
  }

  const match = DECIMAL.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const digits = fraction.replace(/0+$/, "");
  if (digits.length > Math.min(maxDecimals, SCALE)) return null;

  const units = BigInt(whole) * UNIT + BigInt(digits.padEnd(SCALE, "0") || "0");
  return sign ? -units : units;
}

/** Formats units as an exact decimal string with four fraction digits, for SQL parameters. */
export function formatUnits(units) {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const fraction = (abs % UNIT).toString().padStart(SCALE, "0");
  return `${negative ? "-" : ""}${abs / UNIT}.${fraction}`;
}

/** Exact price * quantity in units. */
export function multiplyUnits(priceUnits, quantity) {
  return priceUnits * BigInt(quantity);
}

/** A limit or stop price as accepted from the API: a finite number on the 0.01 tick within range. */
export function isValidPrice(value) {
  if (typeof value !== "number") return false;
  const units = toUnits(value, PRICE_DECIMALS);
  return units !== null && units > 0n && units <= BigInt(MAX_PRICE) * UNIT;
}

export function isValidQuantity(value) {
  return Number.isInteger(value) && value > 0 && value <= MAX_QUANTITY;
}

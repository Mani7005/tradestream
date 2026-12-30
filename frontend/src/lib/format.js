/** 1234.5 -> "1,234.50" */
export const fmt = (n) =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Adding 0 turns a rounded "-0" into a plain 0.
const round = (n) => Number(Number(n).toFixed(2)) + 0;
const sign = (n) => (n > 0 ? "+" : n < 0 ? "-" : "");

/** -5 -> "-$5.00", with the sign in front of the dollar */
export const signedMoney = (n) => `${sign(round(n))}$${fmt(Math.abs(round(n)))}`;

/** 0.5 -> "+0.50%" */
export const signedPercent = (n) => `${sign(round(n))}${Math.abs(round(n)).toFixed(2)}%`;

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatUnits,
  isValidPrice,
  isValidQuantity,
  MAX_PRICE,
  MAX_QUANTITY,
  multiplyUnits,
  toUnits,
} from "../src/services/money.js";

test("price * quantity is exact for values that break float arithmetic", () => {
  const cases = [
    [100.01, 3, "300.0300"],
    [0.1, 3, "0.3000"],
    [227.83, 7, "1594.8100"],
  ];
  for (const [price, quantity, expected] of cases) {
    // The float products are 300.03000000000003, 0.30000000000000004 and 1594.8100000000002.
    assert.notEqual(String(price * quantity), expected.replace(/0+$/, ""));
    assert.equal(formatUnits(multiplyUnits(toUnits(price), quantity)), expected);
  }
});

test("the exact cost equals what a NUMERIC(18, 4) reservation stores", () => {
  // pg returns NUMERIC as a string; the reservation and the fill cost are the same units.
  assert.equal(toUnits("300.0300"), multiplyUnits(toUnits(100.01), 3));
  assert.equal(toUnits("0.3000"), multiplyUnits(toUnits(0.1), 3));
  assert.equal(toUnits("1594.8100"), multiplyUnits(toUnits(227.83), 7));
});

test("parsing never rounds: excess precision and non-decimals are refused", () => {
  assert.equal(toUnits("300.0299"), 3000299n);
  assert.equal(toUnits("300.02999"), null);
  assert.equal(toUnits(0.1 + 0.2), null); // 0.30000000000000004
  assert.equal(toUnits(1e-7), null); // "1e-7"
  assert.equal(toUnits(1e21), null); // "1e+21"
  assert.equal(toUnits(NaN), null);
  assert.equal(toUnits(Infinity), null);
  assert.equal(toUnits("abc"), null);
  assert.equal(toUnits(""), null);
  assert.equal(toUnits(null), null);
  assert.equal(toUnits(10n), null);
  assert.equal(toUnits("10.5000"), 105000n);
  assert.equal(toUnits("-2.5"), -25000n);
  assert.equal(toUnits(100.01, 2), 1000100n);
  assert.equal(toUnits(100.001, 2), null);
});

test("formatUnits renders exact four-decimal strings", () => {
  assert.equal(formatUnits(0n), "0.0000");
  assert.equal(formatUnits(1n), "0.0001");
  assert.equal(formatUnits(3000300n), "300.0300");
  assert.equal(formatUnits(-25000n), "-2.5000");
  assert.equal(formatUnits(999_999_999_999_999_999n), "99999999999999.9999");
});

test("API prices must be finite numbers on the 0.01 tick within range", () => {
  for (const ok of [0.01, 0.1, 1, 100.01, 227.83, MAX_PRICE]) {
    assert.equal(isValidPrice(ok), true, `${ok} should be accepted`);
  }
  const rejected = [
    "100.01", // strings are not accepted
    "5",
    null,
    undefined,
    true,
    {},
    [100],
    NaN,
    Infinity,
    -Infinity,
    0,
    -0,
    -1,
    0.001,
    0.00001,
    100.001,
    227.835,
    0.1 + 0.2,
    MAX_PRICE + 0.01,
    1e21,
  ];
  for (const bad of rejected) {
    assert.equal(isValidPrice(bad), false, `${String(bad)} should be rejected`);
  }
});

test("API quantities must be positive integers within range", () => {
  for (const ok of [1, 3, MAX_QUANTITY]) assert.equal(isValidQuantity(ok), true);
  for (const bad of [0, -1, 1.5, "3", NaN, Infinity, MAX_QUANTITY + 1, null]) {
    assert.equal(isValidQuantity(bad), false, `${String(bad)} should be rejected`);
  }
});

test("the largest allowed order still fits NUMERIC(18, 4)", () => {
  const cost = multiplyUnits(toUnits(MAX_PRICE), MAX_QUANTITY);
  assert.ok(cost < 10n ** 18n);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeTicks } from "./splashPrices.js";

const change = (...prices) => summarizeTicks(prices.map((price) => ({ price })));

test("a change has exactly one sign, and none when it rounds to zero", () => {
  assert.equal(change(100, 101).change, "+1.00%");
  assert.equal(change(100, 99.99).change, "-0.01%");
  assert.equal(change(100, 99.999).change, "0.00%");
  assert.equal(change(100, 99.99).up, false);
});

test("nothing is invented when there are too few prices", () => {
  assert.equal(summarizeTicks([]), null);
  assert.equal(summarizeTicks(undefined), null);
  assert.equal(change(339.4).price, "$339.40");
  assert.equal(change(339.4).change, null);
});

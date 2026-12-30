import { test } from "node:test";
import assert from "node:assert/strict";
import { publishUpdate, startLiveUpdates } from "../src/kafka/liveUpdates.js";
import { localBus } from "../src/kafka/localBus.js";

test("each update reaches only its own room, in the order it was sent", async () => {
  const sent = [];
  await startLiveUpdates({ to: (room) => ({ emit: (event, data) => sent.push([room, event, data]) }) });

  await publishUpdate("market:AAPL", "orderbook:update", { version: 1 });
  await publishUpdate("portfolio:7", "order:update", { id: 5, status: "FILLED" });
  await publishUpdate("market:AAPL", "orderbook:update", { version: 2 });
  while (localBus.queues.size > 0) await new Promise((resolve) => setTimeout(resolve, 1));

  assert.deepEqual(sent, [
    ["market:AAPL", "orderbook:update", { version: 1 }],
    ["portfolio:7", "order:update", { id: 5, status: "FILLED" }],
    ["market:AAPL", "orderbook:update", { version: 2 }],
  ]);
});

test("an update that cannot be published does not disturb the engine", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(localBus, "publish", () => { throw new Error("queue is down"); });
  await assert.doesNotReject(publishUpdate("market:AAPL", "trade", {}));
  assert.equal(console.error.mock.callCount(), 1);
});

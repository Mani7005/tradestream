import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { readJwtSecret } from "../src/config/jwt.js";

test("a missing or blank secret is rejected", () => {
  assert.throws(() => readJwtSecret({}), /JWT_SECRET is not set/);
  assert.throws(() => readJwtSecret({ JWT_SECRET: "   " }), /JWT_SECRET is not set/);
});

test("example values that were published in the repository are rejected", () => {
  for (const JWT_SECRET of [
    "supersecret_change_me",
    "your_super_secret_jwt_key_change_this_in_production",
    "your_super_secret_jwt_key_change_this_in_production_12345",
  ]) {
    assert.throws(() => readJwtSecret({ JWT_SECRET }), /example value/);
  }
});

test("a short secret is rejected and a 32-character one is accepted", () => {
  assert.throws(() => readJwtSecret({ JWT_SECRET: "a".repeat(31) }), /at least 32/);
  assert.equal(readJwtSecret({ JWT_SECRET: "a".repeat(32) }), "a".repeat(32));
});

test("the real server exits at startup when the secret is missing", () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("../src/index.js", import.meta.url))], {
    cwd: tmpdir(), // so a developer's own backend/.env is not picked up
    env: { ...process.env, JWT_SECRET: "" },
    encoding: "utf8",
    timeout: 20_000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /JWT_SECRET is not set/);
});

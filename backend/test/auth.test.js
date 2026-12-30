// Login tokens are checked in two places: HTTP requests and WebSocket connections.
// Both must reject tokens that were not signed with this server's secret.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import { requireAuth, signToken } from "../src/middleware/auth.js";
import { createSocketServer } from "../src/websocket.js";

const USER = { id: 7, email: "user@test.local", name: "Test User" };
const OLD_PUBLIC_SECRET = "supersecret_change_me";

let server;
let io;
let baseUrl;

before(async () => {
  const app = express();
  app.get("/me", requireAuth, (req, res) => res.json({ id: req.user.id }));
  server = http.createServer(app);
  io = createSocketServer(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => io.close(resolve)));

const getMe = (token) => fetch(`${baseUrl}/me`, { headers: { authorization: `Bearer ${token}` } });

/** Connects over Socket.IO's HTTP polling transport and returns the server's reply packet. */
async function socketReply(token) {
  const url = `${baseUrl}/socket.io/?EIO=4&transport=polling`;
  const { sid } = JSON.parse((await (await fetch(url)).text()).slice(1));
  await fetch(`${url}&sid=${sid}`, { method: "POST", body: `40${JSON.stringify({ token })}` });
  return (await fetch(`${url}&sid=${sid}`)).text();
}

test("HTTP accepts a token this server signed", async () => {
  const res = await getMe(signToken(USER));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: 7 });
});

test("HTTP rejects a token forged with the old public secret", async () => {
  const res = await getMe(jwt.sign(USER, OLD_PUBLIC_SECRET));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).code, "TOKEN_INVALID");
});

test("HTTP rejects an unsigned token and an expired token", async () => {
  const unsigned = await getMe(jwt.sign(USER, "", { algorithm: "none" }));
  assert.equal(unsigned.status, 401);

  const expired = await getMe(jwt.sign(USER, process.env.JWT_SECRET, { expiresIn: -1 }));
  assert.equal(expired.status, 401);
  assert.equal((await expired.json()).code, "TOKEN_EXPIRED");
});

test("WebSocket accepts a valid token and rejects a forged one", async () => {
  assert.match(await socketReply(signToken(USER)), /^40/); // 40 = connected
  assert.match(await socketReply(jwt.sign(USER, OLD_PUBLIC_SECRET)), /^44.*Invalid or expired token/); // 44 = refused
});

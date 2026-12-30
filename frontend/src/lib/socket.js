import { io } from "socket.io-client";
import { API_URL } from "./api.js";

let socket = null;

export function connectSocket(token) {
  if (socket) socket.disconnect();
  socket = io(API_URL, {
    auth: token ? { token } : {},
    transports: ["websocket", "polling"],
  });
  return socket;
}

export function getSocket() {
  return socket;
}

/**
 * Passes on the newest price of each symbol a few times a second. In busy hours hundreds
 * arrive every second, and redrawing the screen for each would freeze it. Returns the undo.
 */
export function onPrices(fn, everyMs = 250) {
  const from = socket;
  let latest = new Map();
  let timer = null;
  const onPrice = ({ symbol, price }) => {
    latest.set(symbol, price);
    timer ??= setTimeout(() => {
      timer = null;
      const batch = latest;
      latest = new Map();
      fn(batch);
    }, everyMs);
  };
  from?.on("market:price", onPrice);
  return () => { clearTimeout(timer); from?.off("market:price", onPrice); };
}

/** Runs fn after a lost connection returns, to catch up on what was missed. Returns the undo. */
export function onReconnect(fn) {
  const manager = socket?.io;
  manager?.on("reconnect", fn);
  return () => manager?.off("reconnect", fn);
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

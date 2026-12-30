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

import { WebSocketServer } from "ws";
import { accountIdForSessionToken, COOKIE_NAME } from "./middleware/auth.js";

let wss = null;
const clients = new Set();

function sessionTokenFromCookieHeader(header) {
  if (!header) return null;
  for (const part of String(header).split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE_NAME) {
      try { return decodeURIComponent(rest.join("=")); } catch { return rest.join("="); }
    }
  }
  return null;
}

export function attachWebSocket(server) {
  wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (socket, req) => {
    socket.isAlive = true;
    socket.accountId = null;
    socket.on("pong", () => { socket.isAlive = true; });
    socket.on("close", () => clients.delete(socket));
    clients.add(socket);

    // Bind the socket to the signed-in account when a valid session cookie is
    // present. Account-scoped events are delivered only to that socket.
    accountIdForSessionToken(sessionTokenFromCookieHeader(req.headers.cookie))
      .then((accountId) => { socket.accountId = accountId; })
      .catch(() => { socket.accountId = null; });

    socket.send(JSON.stringify({ type: "hello", message: "19X live channel connected", at: new Date().toISOString() }));
  });
  const interval = setInterval(() => {
    for (const socket of clients) {
      if (!socket.isAlive) { socket.terminate(); clients.delete(socket); continue; }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30000);
  interval.unref?.();
  return wss;
}

export function broadcast(payload) {
  if (!clients.size) return;
  const text = JSON.stringify({ ...payload, at: new Date().toISOString() });
  for (const socket of clients) {
    if (socket.readyState !== 1) continue;
    // Events carrying an accountId are private: only the owning session gets them.
    if (payload.accountId && socket.accountId !== payload.accountId) continue;
    socket.send(text);
  }
}

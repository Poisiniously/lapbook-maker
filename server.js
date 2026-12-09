import express from "express";
import http from "http";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import { resolvePublicAsset } from "./lib/static-policy.js";
import { createRoomStore, isAllowedWsOrigin } from "./lib/collab-rooms.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function readStartupVersionInfo() {
  let sha = "";
  try {
    sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8").trim();
  } catch {
    // Not a git checkout; fall back to version.json at request time.
  }
  let version = "";
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
    if (pkg && typeof pkg.version === "string") version = pkg.version.trim();
  } catch {
    // Ignore unreadable package.json.
  }
  return { sha: sha || null, version: version || null };
}

const STARTUP_VERSION = readStartupVersionInfo();

async function getVersionInfo() {
  if (STARTUP_VERSION.sha) return STARTUP_VERSION;
  let sha = "";
  try {
    const raw = await fs.promises.readFile(path.join(__dirname, "version.json"), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.sha === "string") sha = parsed.sha.trim();
  } catch {
    // Ignore missing or unreadable version.json.
  }
  return { sha: sha || null, version: STARTUP_VERSION.version };
}

app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

app.get("/version.json", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(await getVersionInfo());
});

app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).end();
  }
  const resolved = resolvePublicAsset(req.path, __dirname);
  if (resolved.status !== 200) {
    return res.status(resolved.status).end();
  }
  fs.promises.stat(resolved.filePath).then((stats) => {
    if (!stats.isFile()) return res.status(404).end();
    if (resolved.immutable) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      res.setHeader("Cache-Control", "no-store");
    }
    res.sendFile(resolved.filePath, { dotfiles: "deny" }, (err) => {
      if (err && !res.headersSent) {
        res.status(err.statusCode === 404 ? 404 : 500).end();
      }
    });
  }).catch(() => {
    res.status(404).end();
  });
});

app.use((_req, res) => {
  res.status(404).end();
});

const server = http.createServer(app);
const roomStore = createRoomStore();
const roomSockets = new Map(); // roomCode -> Map<clientId, WebSocket>

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 4 * 1024 * 1024
});

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(roomCode, payload, excludeClientId = null) {
  const peers = roomSockets.get(roomCode);
  if (!peers) return;
  const serialized = JSON.stringify(payload);
  for (const [peerId, peerSocket] of peers.entries()) {
    if (excludeClientId && peerId === excludeClientId) continue;
    if (peerSocket.readyState === WebSocket.OPEN) {
      peerSocket.send(serialized);
    }
  }
}

function detachSocketFromRoom(ws) {
  const code = ws.roomCode;
  const clientId = ws.clientId;
  if (!code) return;
  ws.roomCode = null;
  const peers = roomSockets.get(code);
  if (peers) {
    if (peers.get(clientId) === ws) peers.delete(clientId);
    if (peers.size === 0) roomSockets.delete(code);
  }
  const result = roomStore.leaveRoom(code, clientId);
  if (result.ok) {
    broadcastToRoom(code, {
      type: "user:left",
      clientId,
      name: result.participant.name
    });
  }
}

function attachSocketToRoom(ws, roomCode) {
  let peers = roomSockets.get(roomCode);
  if (!peers) {
    peers = new Map();
    roomSockets.set(roomCode, peers);
  }
  peers.set(ws.clientId, ws);
  ws.roomCode = roomCode;
}

server.on("upgrade", (req, socket, head) => {
  let pathname = "";
  try {
    pathname = new URL(req.url || "/", "http://localhost").pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname !== "/ws") {
    socket.destroy();
    return;
  }
  if (!isAllowedWsOrigin(req)) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws) => {
  ws.clientId = "u-" + crypto.randomBytes(6).toString("hex");
  ws.roomCode = null;
  ws.isAlive = true;

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : raw.toString("utf8"));
    } catch {
      sendJson(ws, { type: "room:error", message: "Ungültiges Nachrichtenformat." });
      return;
    }
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") {
      return;
    }

    if (msg.type === "ping") {
      sendJson(ws, { type: "pong" });
      return;
    }

    if (msg.type === "room:create") {
      detachSocketFromRoom(ws);
      const created = roomStore.createRoom(ws.clientId, msg);
      if (!created.ok) {
        sendJson(ws, { type: "room:error", message: created.error });
        return;
      }
      attachSocketToRoom(ws, created.room.code);
      sendJson(ws, roomStore.serializeRoomInit(created.room, ws.clientId));
      return;
    }

    if (msg.type === "room:join") {
      detachSocketFromRoom(ws);
      const joined = roomStore.joinRoom(msg.code, ws.clientId, msg);
      if (!joined.ok) {
        sendJson(ws, { type: "room:error", message: joined.error });
        return;
      }
      attachSocketToRoom(ws, joined.room.code);
      sendJson(ws, roomStore.serializeRoomInit(joined.room, ws.clientId));
      broadcastToRoom(joined.room.code, {
        type: "user:joined",
        user: joined.participant
      }, ws.clientId);
      return;
    }

    if (msg.type === "room:leave") {
      detachSocketFromRoom(ws);
      sendJson(ws, { type: "room:left" });
      return;
    }

    if (msg.type === "user:update") {
      if (!ws.roomCode) return;
      const updated = roomStore.updateParticipant(ws.roomCode, ws.clientId, msg);
      if (updated.ok) {
        broadcastToRoom(ws.roomCode, {
          type: "user:updated",
          user: updated.participant
        });
      }
      return;
    }

    if (!ws.roomCode) {
      return;
    }

    const applied = roomStore.applyAction(ws.roomCode, ws.clientId, msg);
    if (!applied.ok) {
      sendJson(ws, { type: "room:error", message: applied.error });
      return;
    }
    if (applied.broadcast) {
      broadcastToRoom(ws.roomCode, applied.broadcast, ws.clientId);
    }
  });

  ws.on("close", () => {
    detachSocketFromRoom(ws);
  });

  ws.on("error", () => {
    detachSocketFromRoom(ws);
  });
});

const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      detachSocketFromRoom(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  roomStore.pruneIdleRooms();
}, 30000);
heartbeatTimer.unref();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Lapbook Maker running at http://0.0.0.0:${PORT}`);
});

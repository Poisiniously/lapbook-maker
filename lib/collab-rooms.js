import crypto from "crypto";
import { defaults, migrateType, normalizeElement, normalizeCover } from "../js/model.js";
import { templates } from "../js/data.js";
import { clamp } from "../js/util.js";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_RE = /^[A-Z2-9]{6}$/;
export const MAX_ROOMS = 200;
export const MAX_PARTICIPANTS = 16;
export const MAX_ELEMENTS = 500;
export const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
export const COLLAB_COLORS = [
  "#7957c8",
  "#e85d75",
  "#2a9d8f",
  "#e07a2f",
  "#3b82f6",
  "#c026d3"
];

export function sanitizeRoomCode(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, "");
  return ROOM_CODE_RE.test(cleaned) ? cleaned : null;
}

export function sanitizeDisplayName(raw) {
  if (typeof raw !== "string") return "Gast";
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  return cleaned || "Gast";
}

export function sanitizeColor(raw, fallbackIndex = 0) {
  if (typeof raw === "string" && /^#[0-9a-f]{6}$/i.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return COLLAB_COLORS[Math.abs(fallbackIndex) % COLLAB_COLORS.length];
}

export function normalizeProject(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawElements = Array.isArray(source.elements) ? source.elements : [];
  const usedIds = new Set();
  const elements = [];

  for (const entry of rawElements) {
    if (elements.length >= MAX_ELEMENTS) break;
    if (!entry || typeof entry !== "object") continue;
    const migrated = migrateType(entry.type);
    if (!Object.hasOwn(templates, migrated)) continue;
    let normalized;
    try {
      normalized = normalizeElement(entry, false);
    } catch {
      continue;
    }
    if (usedIds.has(normalized.id)) continue;
    usedIds.add(normalized.id);
    elements.push(normalized);
  }

  return {
    title: String(source.title != null ? source.title : defaults.title).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 60),
    paper: typeof source.paper === "string" && /^#[0-9a-f]{6}$/i.test(source.paper) ? source.paper : defaults.paper,
    guides: source.guides !== false,
    cover: normalizeCover(source.cover),
    elements
  };
}

export function isAllowedWsOrigin(req) {
  const origin = req && req.headers ? req.headers.origin : undefined;
  if (!origin) return true;
  let originUrl;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    return false;
  }
  const forwardedHost = typeof req.headers["x-forwarded-host"] === "string"
    ? req.headers["x-forwarded-host"].split(",")[0].trim().toLowerCase()
    : "";
  const directHost = typeof req.headers.host === "string"
    ? req.headers.host.trim().toLowerCase()
    : "";
  const originHost = originUrl.host.toLowerCase();
  const originHostname = originUrl.hostname.toLowerCase();
  const allowedHosts = new Set([forwardedHost, directHost].filter(Boolean));
  if (allowedHosts.has(originHost)) return true;

  // Permit localhost / 127.0.0.1 equivalence on the same port during local development.
  const isLoopback = (h) => h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  for (const host of allowedHosts) {
    const idx = host.lastIndexOf(":");
    const hostName = idx > -1 && !host.endsWith("]") ? host.slice(0, idx) : host;
    const hostPort = idx > -1 && !host.endsWith("]") ? host.slice(idx + 1) : "";
    const originPort = originUrl.port || (originUrl.protocol === "https:" ? "443" : "80");
    if (isLoopback(originHostname) && isLoopback(hostName) && (!hostPort || hostPort === originPort)) {
      return true;
    }
  }
  return false;
}

export function generateRoomCode(existingCodes) {
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const bytes = crypto.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i += 1) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!existingCodes || !existingCodes.has(code)) return code;
  }
  return null;
}

function serializeParticipant(p) {
  return {
    clientId: p.clientId,
    name: p.name,
    color: p.color,
    selectedId: p.selectedId || null
  };
}

export function createRoomStore(options = {}) {
  const maxRooms = Number.isInteger(options.maxRooms) ? options.maxRooms : MAX_ROOMS;
  const maxParticipants = Number.isInteger(options.maxParticipants) ? options.maxParticipants : MAX_PARTICIPANTS;
  const idleTtlMs = Number.isFinite(options.idleTtlMs) ? options.idleTtlMs : ROOM_IDLE_TTL_MS;
  const rooms = new Map();

  function pruneIdleRooms(now = Date.now()) {
    let removed = 0;
    for (const [code, room] of rooms.entries()) {
      if (room.participants.size === 0 && now - room.lastActiveAt > idleTtlMs) {
        rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  function createRoom(clientId, payload = {}, now = Date.now()) {
    pruneIdleRooms(now);
    if (rooms.size >= maxRooms) {
      return { ok: false, error: "Maximale Anzahl aktiver Räume erreicht. Bitte versuche es gleich noch einmal." };
    }
    const code = generateRoomCode(rooms);
    if (!code) {
      return { ok: false, error: "Raumcode konnte nicht erstellt werden." };
    }
    const participant = {
      clientId,
      name: sanitizeDisplayName(payload.name),
      color: sanitizeColor(payload.color, 0),
      selectedId: null
    };
    const room = {
      code,
      rev: 1,
      createdAt: now,
      lastActiveAt: now,
      project: normalizeProject(payload.project),
      participants: new Map([[clientId, participant]])
    };
    rooms.set(code, room);
    return { ok: true, room, participant: serializeParticipant(participant) };
  }

  function joinRoom(rawCode, clientId, payload = {}, now = Date.now()) {
    pruneIdleRooms(now);
    const code = sanitizeRoomCode(rawCode);
    if (!code) {
      return { ok: false, error: "Bitte gib einen gültigen 6-stelligen Raumcode ein." };
    }
    const room = rooms.get(code);
    if (!room) {
      return { ok: false, error: "Raum nicht gefunden. Prüfe den Code oder starte einen neuen Raum." };
    }
    if (!room.participants.has(clientId) && room.participants.size >= maxParticipants) {
      return { ok: false, error: "Dieser Raum ist voll (maximal " + maxParticipants + " Personen)." };
    }
    const usedColors = new Set(Array.from(room.participants.values()).map((p) => p.color));
    let fallbackIndex = room.participants.size;
    for (let i = 0; i < COLLAB_COLORS.length; i += 1) {
      if (!usedColors.has(COLLAB_COLORS[i])) {
        fallbackIndex = i;
        break;
      }
    }
    const participant = {
      clientId,
      name: sanitizeDisplayName(payload.name),
      color: sanitizeColor(payload.color, fallbackIndex),
      selectedId: null
    };
    room.participants.set(clientId, participant);
    room.lastActiveAt = now;
    return { ok: true, room, participant: serializeParticipant(participant) };
  }

  function leaveRoom(rawCode, clientId, now = Date.now()) {
    const code = sanitizeRoomCode(rawCode);
    if (!code) return { ok: false };
    const room = rooms.get(code);
    if (!room) return { ok: false };
    const participant = room.participants.get(clientId);
    if (!participant) return { ok: false };
    room.participants.delete(clientId);
    room.lastActiveAt = now;
    return { ok: true, room, participant: serializeParticipant(participant) };
  }

  function updateParticipant(rawCode, clientId, payload = {}, now = Date.now()) {
    const code = sanitizeRoomCode(rawCode);
    if (!code) return { ok: false };
    const room = rooms.get(code);
    if (!room) return { ok: false };
    const participant = room.participants.get(clientId);
    if (!participant) return { ok: false };
    if (typeof payload.name === "string") participant.name = sanitizeDisplayName(payload.name);
    if (typeof payload.color === "string") participant.color = sanitizeColor(payload.color, 0);
    room.lastActiveAt = now;
    return { ok: true, room, participant: serializeParticipant(participant) };
  }

  function applyAction(rawCode, clientId, msg, now = Date.now()) {
    const code = sanitizeRoomCode(rawCode);
    if (!code || !msg || typeof msg !== "object") {
      return { ok: false, error: "Ungültige Nachricht." };
    }
    const room = rooms.get(code);
    if (!room) {
      return { ok: false, error: "Raum existiert nicht mehr." };
    }
    const participant = room.participants.get(clientId);
    if (!participant) {
      return { ok: false, error: "Nicht Mitglied dieses Raums." };
    }
    room.lastActiveAt = now;

    if (msg.type === "element:upsert") {
      const rawEl = msg.element;
      if (!rawEl || typeof rawEl !== "object" || typeof rawEl.id !== "string" || !rawEl.id || rawEl.id.length > 80) {
        return { ok: false, error: "Ungültiges Element." };
      }
      const migrated = migrateType(rawEl.type);
      if (!Object.hasOwn(templates, migrated)) {
        return { ok: false, error: "Unbekannter Elementtyp." };
      }
      let normalized;
      try {
        normalized = normalizeElement(rawEl, false);
      } catch {
        return { ok: false, error: "Element konnte nicht verarbeitet werden." };
      }
      const existingIndex = room.project.elements.findIndex((el) => el.id === normalized.id);
      let insertIndex = existingIndex;
      if (existingIndex >= 0) {
        room.project.elements[existingIndex] = normalized;
      } else {
        if (room.project.elements.length >= MAX_ELEMENTS) {
          return { ok: false, error: "Maximal " + MAX_ELEMENTS + " Elemente möglich." };
        }
        if (Number.isInteger(msg.index) && msg.index >= 0 && msg.index <= room.project.elements.length) {
          room.project.elements.splice(msg.index, 0, normalized);
          insertIndex = msg.index;
        } else {
          room.project.elements.push(normalized);
          insertIndex = room.project.elements.length - 1;
        }
      }
      room.rev += 1;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "element:upsert",
          rev: room.rev,
          clientId,
          element: normalized,
          index: insertIndex
        }
      };
    }

    if (msg.type === "element:delete") {
      if (typeof msg.id !== "string" || !msg.id || msg.id.length > 80) {
        return { ok: false, error: "Ungültige Element-ID." };
      }
      const before = room.project.elements.length;
      room.project.elements = room.project.elements.filter((el) => el.id !== msg.id);
      if (room.project.elements.length === before) {
        return { ok: true, rev: room.rev, broadcast: null };
      }
      for (const member of room.participants.values()) {
        if (member.selectedId === msg.id) member.selectedId = null;
      }
      room.rev += 1;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "element:delete",
          rev: room.rev,
          clientId,
          id: msg.id
        }
      };
    }

    if (msg.type === "element:reorder") {
      if (!Array.isArray(msg.order) || msg.order.length > MAX_ELEMENTS) {
        return { ok: false, error: "Ungültige Reihenfolge." };
      }
      const byId = new Map(room.project.elements.map((el) => [el.id, el]));
      const ordered = [];
      const seen = new Set();
      for (const id of msg.order) {
        if (typeof id === "string" && byId.has(id) && !seen.has(id)) {
          ordered.push(byId.get(id));
          seen.add(id);
        }
      }
      for (const el of room.project.elements) {
        if (!seen.has(el.id)) ordered.push(el);
      }
      room.project.elements = ordered;
      room.rev += 1;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "element:reorder",
          rev: room.rev,
          clientId,
          order: ordered.map((el) => el.id)
        }
      };
    }

    if (msg.type === "project:meta") {
      if (typeof msg.title === "string") {
        room.project.title = msg.title.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 60);
      }
      if (typeof msg.paper === "string" && /^#[0-9a-f]{6}$/i.test(msg.paper)) {
        room.project.paper = msg.paper;
      }
      if (typeof msg.guides === "boolean") {
        room.project.guides = msg.guides;
      }
      room.rev += 1;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "project:meta",
          rev: room.rev,
          clientId,
          title: room.project.title,
          paper: room.project.paper,
          guides: room.project.guides
        }
      };
    }

    if (msg.type === "cover:update") {
      room.project.cover = normalizeCover(msg.cover);
      room.rev += 1;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "cover:update",
          rev: room.rev,
          clientId,
          cover: room.project.cover
        }
      };
    }

    if (msg.type === "project:replace") {
      room.project = normalizeProject(msg.project);
      const validIds = new Set(room.project.elements.map((el) => el.id));
      for (const member of room.participants.values()) {
        if (member.selectedId && !validIds.has(member.selectedId)) {
          member.selectedId = null;
        }
      }
      room.rev += 1;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "project:replace",
          rev: room.rev,
          clientId,
          project: room.project
        }
      };
    }

    if (msg.type === "selection:change") {
      const nextId = typeof msg.selectedId === "string" && msg.selectedId.length <= 80 &&
        room.project.elements.some((el) => el.id === msg.selectedId)
        ? msg.selectedId
        : null;
      if (participant.selectedId === nextId) {
        return { ok: true, rev: room.rev, broadcast: null };
      }
      participant.selectedId = nextId;
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "selection:change",
          clientId,
          selectedId: nextId
        }
      };
    }

    if (msg.type === "cursor:move") {
      const visible = msg.visible !== false;
      const x = Number.isFinite(Number(msg.x)) ? Math.round(clamp(Number(msg.x), -20, 1020) * 10) / 10 : 0;
      const y = Number.isFinite(Number(msg.y)) ? Math.round(clamp(Number(msg.y), -20, 720) * 10) / 10 : 0;
      const closed = Boolean(msg.closed);
      return {
        ok: true,
        rev: room.rev,
        broadcast: {
          type: "cursor:move",
          clientId,
          x,
          y,
          visible,
          closed
        }
      };
    }

    return { ok: false, error: "Unbekannte Aktion." };
  }

  function serializeRoomInit(room, selfClientId) {
    return {
      type: "room:init",
      code: room.code,
      rev: room.rev,
      clientId: selfClientId,
      project: room.project,
      users: Array.from(room.participants.values()).map(serializeParticipant)
    };
  }

  function getRoom(rawCode) {
    const code = sanitizeRoomCode(rawCode);
    return code ? rooms.get(code) || null : null;
  }

  return {
    rooms,
    createRoom,
    joinRoom,
    leaveRoom,
    updateParticipant,
    applyAction,
    serializeRoomInit,
    pruneIdleRooms,
    getRoom
  };
}

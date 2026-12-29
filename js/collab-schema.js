// Pure Firebase collaboration payload serializers, validators, and deserializers.
import { t } from "./i18n.js?v=modules-53";
import { defaults, normalizeCover, normalizeElement } from "./model.js?v=modules-53";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_RE = /^[A-Z2-9]{6}$/;
export const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const RASTER_DATA_URL_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const MAX_COVER_IMAGE_LEN = 400000;
export const MAX_PHOTO_IMAGE_LEN = 450000;
export const COLLAB_COLORS = ["#7957c8", "#e85d75", "#2a9d8f", "#e07a2f", "#3b82f6", "#c026d3"];

export function sanitizeRoomCode(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, "");
  return ROOM_CODE_RE.test(cleaned) ? cleaned : null;
}

export function generateRoomCode() {
  const alphabet = ROOM_CODE_ALPHABET;
  let code = "";
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i += 1) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    return code;
  }
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function sanitizeDisplayName(raw, fallback = t("Gast")) {
  const cleaned = String(raw == null ? "" : raw)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  return cleaned || fallback;
}

export function sanitizeColor(raw, fallbackIndex = 0) {
  if (typeof raw === "string" && HEX_COLOR_RE.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return COLLAB_COLORS[Math.abs(fallbackIndex) % COLLAB_COLORS.length];
}

export function sanitizeFirestoreRasterUrl(value, maxLen) {
  if (typeof value !== "string" || value.length === 0) return "";
  if (value.length < 24 || value.length > maxLen) return "";
  return RASTER_DATA_URL_RE.test(value) ? value : "";
}

export function sanitizeElementId(raw) {
  if (typeof raw === "string" && VALID_ID_RE.test(raw)) return raw;
  return "el-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export function serializeRoomCreatePayload(project, { code, uid, timestamp }) {
  const cover = normalizeCover(project && project.cover);
  const title = String(project && project.title != null ? project.title : defaults.title).slice(0, 60);
  const paper = project && HEX_COLOR_RE.test(String(project.paper || "")) ? project.paper : defaults.paper;
  return {
    code,
    ownerId: uid,
    title,
    paper,
    guides: !project || project.guides !== false,
    coverMode: cover.mode,
    coverImageFit: cover.imageFit,
    coverDrawing: sanitizeFirestoreRasterUrl(cover.drawing, MAX_COVER_IMAGE_LEN),
    coverImage: sanitizeFirestoreRasterUrl(cover.image, MAX_COVER_IMAGE_LEN),
    updatedBy: uid,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

export function serializeRoomMetaUpdate({ title, paper, guides, uid, timestamp }) {
  return {
    title: String(title != null ? title : defaults.title).slice(0, 60),
    paper: HEX_COLOR_RE.test(String(paper || "")) ? paper : defaults.paper,
    guides: guides !== false,
    updatedBy: uid,
    updatedAt: timestamp
  };
}

export function serializeRoomCoverUpdate(rawCover, { uid, timestamp }) {
  const cover = normalizeCover(rawCover);
  return {
    coverMode: cover.mode,
    coverImageFit: cover.imageFit,
    coverDrawing: sanitizeFirestoreRasterUrl(cover.drawing, MAX_COVER_IMAGE_LEN),
    coverImage: sanitizeFirestoreRasterUrl(cover.image, MAX_COVER_IMAGE_LEN),
    updatedBy: uid,
    updatedAt: timestamp
  };
}

export function serializeMemberCreatePayload({ uid, roomId, name, color, selectedId, timestamp }) {
  const cleanSelected = typeof selectedId === "string" && VALID_ID_RE.test(selectedId) ? selectedId : "";
  return {
    uid,
    roomId,
    name: sanitizeDisplayName(name),
    color: sanitizeColor(color),
    selectedId: cleanSelected,
    joinedAt: timestamp,
    updatedAt: timestamp
  };
}

export function serializeMemberProfileUpdate({ name, color, timestamp }) {
  return {
    name: sanitizeDisplayName(name),
    color: sanitizeColor(color),
    updatedAt: timestamp
  };
}

export function serializeMemberSelectionUpdate({ selectedId, timestamp }) {
  const cleanSelected = typeof selectedId === "string" && VALID_ID_RE.test(selectedId) ? selectedId : "";
  return {
    selectedId: cleanSelected,
    updatedAt: timestamp
  };
}

function buildMutableElementFields(rawElement, order) {
  const normalized = normalizeElement(rawElement, false);
  const safeOrder = Number.isFinite(Number(order))
    ? Math.max(0, Math.min(100000, Math.round(Number(order))))
    : 0;
  const payload = {
    order: safeOrder,
    x: Math.max(-700, Math.min(1100, Math.round(Number(normalized.x) || 0))),
    y: Math.max(-700, Math.min(800, Math.round(Number(normalized.y) || 0))),
    w: Math.max(45, Math.min(600, Math.round(Number(normalized.w) || 120))),
    h: Math.max(40, Math.min(500, Math.round(Number(normalized.h) || 120))),
    rotation: Math.max(-360, Math.min(360, Number(normalized.rotation) || 0)),
    text: String(normalized.text || "").slice(0, 500),
    secondary: String(normalized.secondary || "").slice(0, 6200),
    bg: HEX_COLOR_RE.test(normalized.bg) ? normalized.bg : "#ffeab3",
    color: HEX_COLOR_RE.test(normalized.color) ? normalized.color : "#231c34",
    open: Boolean(normalized.open),
    openPanels: Array.isArray(normalized.openPanels) ? normalized.openPanels.slice(0, 12) : []
  };

  if (Array.isArray(normalized.parts)) {
    payload.parts = normalized.parts.slice(0, 12).map((p) => String(p).slice(0, 500));
  }
  if (typeof normalized.centerSides === "number") {
    payload.centerSides = Math.max(3, Math.min(12, Math.round(normalized.centerSides)));
  }
  if (typeof normalized.centerSidesAuto === "boolean") {
    payload.centerSidesAuto = normalized.centerSidesAuto;
  }
  if (typeof normalized.points === "number") {
    payload.points = Math.max(3, Math.min(16, Math.round(normalized.points)));
  }
  if (normalized.spine === "left" || normalized.spine === "top") {
    payload.spine = normalized.spine;
  }
  if (normalized.dir === "vertical" || normalized.dir === "horizontal") {
    payload.dir = normalized.dir;
  }
  if (typeof normalized.page === "number") {
    payload.page = Math.max(0, Math.min(8, Math.round(normalized.page)));
  }
  if (typeof normalized.spin === "number") {
    payload.spin = Math.max(0, Math.min(12, Math.round(normalized.spin)));
  }
  if (normalized.type === "photo") {
    payload.image = sanitizeFirestoreRasterUrl(normalized.image, MAX_PHOTO_IMAGE_LEN);
    payload.imageFit = normalized.imageFit === "contain" ? "contain" : "cover";
  }

  return { normalized, payload };
}

export function serializeElementCreatePayload(rawElement, { roomId, order, uid, timestamp }) {
  const { normalized, payload } = buildMutableElementFields(rawElement, order);
  const id = sanitizeElementId(normalized.id);
  return Object.assign(
    {
      id,
      roomId,
      type: normalized.type
    },
    payload,
    {
      createdBy: uid,
      updatedBy: uid,
      createdAt: timestamp,
      updatedAt: timestamp
    }
  );
}

export function serializeElementUpdatePayload(rawElement, { order, uid, timestamp }) {
  const { payload } = buildMutableElementFields(rawElement, order);
  return Object.assign(payload, {
    updatedBy: uid,
    updatedAt: timestamp
  });
}

export function deserializeRoomProject(roomData, elementDocs) {
  const source = roomData && typeof roomData === "object" ? roomData : {};
  const sortedDocs = Array.isArray(elementDocs)
    ? elementDocs
      .filter((doc) => doc && typeof doc === "object" && typeof doc.type === "string")
      .slice()
      .sort((a, b) => {
        const orderA = Number.isFinite(Number(a.order)) ? Number(a.order) : 0;
        const orderB = Number.isFinite(Number(b.order)) ? Number(b.order) : 0;
        if (orderA !== orderB) return orderA - orderB;
        return String(a.id || "").localeCompare(String(b.id || ""));
      })
    : [];

  const elements = [];
  for (const docData of sortedDocs) {
    try {
      const normalized = normalizeElement(
        Object.assign({}, docData, {
          image: docData.image ? docData.image : null
        }),
        false
      );
      elements.push(normalized);
    } catch {
      // Ignore malformed/unknown element types safely
    }
  }

  return {
    title: String(source.title != null ? source.title : defaults.title).slice(0, 60),
    paper: HEX_COLOR_RE.test(String(source.paper || "")) ? source.paper : defaults.paper,
    guides: source.guides !== false,
    cover: normalizeCover({
      mode: source.coverMode,
      imageFit: source.coverImageFit,
      drawing: source.coverDrawing || null,
      image: source.coverImage || null
    }),
    elements
  };
}

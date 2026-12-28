import test from "node:test";
import assert from "node:assert/strict";
import {
  ROOM_CODE_RE,
  sanitizeRoomCode,
  generateRoomCode,
  sanitizeDisplayName,
  sanitizeColor,
  sanitizeFirestoreRasterUrl,
  serializeRoomCreatePayload,
  serializeRoomMetaUpdate,
  serializeRoomCoverUpdate,
  serializeMemberCreatePayload,
  serializeElementCreatePayload,
  serializeElementUpdatePayload,
  deserializeRoomProject
} from "../js/collab-schema.js";
import { diffProjectChanges, rebaseForRetries, mergePending } from "../js/collab-diff.js";
import { normalizeElement, defaults } from "../js/model.js";

const FAKE_TS = "__SERVER_TIMESTAMP__";

test("room code generation and sanitization enforce 6-char uppercase alphabet without 0/1/O/I", () => {
  for (let i = 0; i < 20; i += 1) {
    assert.match(generateRoomCode(), ROOM_CODE_RE);
  }
  assert.equal(sanitizeRoomCode("k4m-9qp"), "K4M9QP");
  assert.equal(sanitizeRoomCode("  ab23cd "), "AB23CD");
  assert.equal(sanitizeRoomCode("0O1IAB"), null);
  assert.equal(sanitizeRoomCode("SHORT"), null);
  assert.equal(sanitizeRoomCode(null), null);

  assert.equal(sanitizeDisplayName("  Anna \n\t  Müller  "), "Anna Müller");
  assert.equal(sanitizeDisplayName("   "), "Gast");
  assert.equal(sanitizeDisplayName("A".repeat(40)).length, 24);
  assert.equal(sanitizeColor("#FF55AA", 0), "#ff55aa");
  assert.match(sanitizeColor("javascript:alert(1)", 2), /^#[0-9a-f]{6}$/);
});

test("serializeRoomCreatePayload and cover updates strip unsafe SVG/JS URLs and oversized payloads", () => {
  const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
  const payload = serializeRoomCreatePayload(
    {
      title: "X".repeat(120),
      paper: "#eef4fa",
      guides: false,
      cover: {
        mode: "image",
        imageFit: "contain",
        drawing: "data:image/svg+xml;base64,PHN2Zz4=",
        image: validPng
      }
    },
    { code: "K4M9QP", uid: "user_1", timestamp: FAKE_TS }
  );

  assert.equal(payload.code, "K4M9QP");
  assert.equal(payload.ownerId, "user_1");
  assert.equal(payload.updatedBy, "user_1");
  assert.equal(payload.title.length, 60);
  assert.equal(payload.paper, "#eef4fa");
  assert.equal(payload.guides, false);
  assert.equal(payload.coverMode, "image");
  assert.equal(payload.coverImageFit, "contain");
  assert.equal(payload.coverDrawing, "");
  assert.equal(payload.coverImage, validPng);
  assert.equal(payload.createdAt, FAKE_TS);
  assert.equal(payload.updatedAt, FAKE_TS);

  const meta = serializeRoomMetaUpdate({ title: "Team", paper: "invalid", guides: true, uid: "user_2", timestamp: FAKE_TS });
  assert.deepEqual(Object.keys(meta).sort(), ["guides", "paper", "title", "updatedAt", "updatedBy"]);
  assert.equal(meta.paper, defaults.paper);

  const cov = serializeRoomCoverUpdate(
    { mode: "draw", drawing: "javascript:alert(1)", image: "data:image/png;base64," + "A".repeat(500000) },
    { uid: "user_2", timestamp: FAKE_TS }
  );
  assert.equal(cov.coverDrawing, "");
  assert.equal(cov.coverImage, "");
  assert.equal(sanitizeFirestoreRasterUrl("data:image/webp;base64,UklGRh4AAABXRUJQ", 1000), "data:image/webp;base64,UklGRh4AAABXRUJQ");
});

test("serializeMemberCreatePayload contains strictly non-PII fields matching Firestore rules", () => {
  const member = serializeMemberCreatePayload({
    uid: "uid_abc",
    roomId: "K4M9QP",
    name: "Ben",
    color: "#2a9d8f",
    selectedId: "el-123",
    timestamp: FAKE_TS
  });

  assert.deepEqual(
    Object.keys(member).sort(),
    ["color", "joinedAt", "name", "roomId", "selectedId", "uid", "updatedAt"]
  );
  assert.equal("email" in member, false);
  assert.equal(member.selectedId, "el-123");

  const badSel = serializeMemberCreatePayload({
    uid: "uid_abc",
    roomId: "K4M9QP",
    name: "Ben",
    color: "#2a9d8f",
    selectedId: "../../etc/passwd",
    timestamp: FAKE_TS
  });
  assert.equal(badSel.selectedId, "");
});

test("serializeElementCreatePayload and UpdatePayload strip undefined fields and preserve immutables", () => {
  const note = normalizeElement({ id: "el-note-1", type: "note", text: "Hallo", x: 100, y: 80 }, false);
  const created = serializeElementCreatePayload(note, {
    roomId: "K4M9QP",
    order: 2,
    uid: "user_1",
    timestamp: FAKE_TS
  });

  // Firestore rejects undefined values in maps
  for (const [key, val] of Object.entries(created)) {
    assert.notEqual(val, undefined, `Field ${key} must not be undefined`);
  }
  assert.equal(created.id, "el-note-1");
  assert.equal(created.roomId, "K4M9QP");
  assert.equal(created.type, "note");
  assert.equal(created.order, 2);
  assert.equal(created.createdBy, "user_1");
  assert.equal("parts" in created, false);
  assert.equal("image" in created, false);

  const updated = serializeElementUpdatePayload(note, {
    order: 3,
    uid: "user_2",
    timestamp: FAKE_TS
  });
  // Immutable fields MUST NOT appear in updateDoc payload
  assert.equal("id" in updated, false);
  assert.equal("roomId" in updated, false);
  assert.equal("type" in updated, false);
  assert.equal("createdBy" in updated, false);
  assert.equal("createdAt" in updated, false);
  assert.equal(updated.order, 3);
  assert.equal(updated.updatedBy, "user_2");

  // Photo element stores empty string when image is absent
  const photo = normalizeElement({ id: "el-photo-1", type: "photo", image: null }, false);
  const photoPayload = serializeElementCreatePayload(photo, {
    roomId: "K4M9QP",
    order: 0,
    uid: "user_1",
    timestamp: FAKE_TS
  });
  assert.equal(photoPayload.image, "");
  assert.equal(photoPayload.imageFit, "cover");
});

test("deserializeRoomProject sorts elements stably by order and ignores unknown element types", () => {
  const roomDoc = {
    title: "Weltall",
    paper: "#eef4fa",
    guides: true,
    coverMode: "draw",
    coverImageFit: "cover",
    coverDrawing: "",
    coverImage: ""
  };
  const docs = [
    serializeElementCreatePayload(normalizeElement({ id: "el-b", type: "note", text: "Zweiter" }, false), { roomId: "K4M9QP", order: 2, uid: "u1", timestamp: FAKE_TS }),
    { id: "el-bad", type: "__proto__", order: 1 },
    serializeElementCreatePayload(normalizeElement({ id: "el-a", type: "flap", text: "Erster" }, false), { roomId: "K4M9QP", order: 0, uid: "u1", timestamp: FAKE_TS })
  ];
  const project = deserializeRoomProject(roomDoc, docs);
  assert.equal(project.title, "Weltall");
  assert.equal(project.paper, "#eef4fa");
  assert.equal(project.elements.length, 2);
  assert.equal(project.elements[0].id, "el-a");
  assert.equal(project.elements[1].id, "el-b");
});

test("diffProjectChanges emits minimal delta operations for meta, elements, reorder, and bulk replace", () => {
  const el1 = normalizeElement({ id: "el-1", type: "flap", text: "A" }, false);
  const el2 = normalizeElement({ id: "el-2", type: "note", text: "B" }, false);
  const base = {
    title: "Team",
    paper: "#fffdf7",
    guides: true,
    cover: { mode: "draw", drawing: null, image: null, imageFit: "cover" },
    elements: [el1, el2]
  };

  const metaDiff = diffProjectChanges(base, Object.assign({}, base, { paper: "#eef4fa" }));
  assert.equal(metaDiff.length, 1);
  assert.equal(metaDiff[0].type, "project:meta");

  const updDiff = diffProjectChanges(base, Object.assign({}, base, { elements: [Object.assign({}, el1, { text: "A2" }), el2] }));
  assert.equal(updDiff.length, 1);
  assert.equal(updDiff[0].type, "element:upsert");

  const reorderDiff = diffProjectChanges(base, Object.assign({}, base, { elements: [el2, el1] }));
  assert.equal(reorderDiff.length, 1);
  assert.equal(reorderDiff[0].type, "element:reorder");
  assert.deepEqual(reorderDiff[0].order, ["el-2", "el-1"]);

  const delDiff = diffProjectChanges(base, Object.assign({}, base, { elements: [el2] }));
  assert.equal(delDiff.length, 1);
  assert.equal(delDiff[0].type, "element:delete");

  const many = Array.from({ length: 12 }, (_, i) => normalizeElement({ id: "bulk-" + i, type: "note" }, false));
  const bulkDiff = diffProjectChanges(base, Object.assign({}, base, { elements: many }));
  assert.equal(bulkDiff.length, 1);
  assert.equal(bulkDiff[0].type, "project:replace");
});

test("rebaseForRetries makes a failed upsert show up as an add again", () => {
  // Baseline already advanced to the local state, but the write for "a" failed.
  const next = { title: "T", paper: "#fffdf7", guides: true, cover: null, elements: [{ id: "a", x: 5 }, { id: "b", x: 2 }] };
  const rebased = rebaseForRetries(next, next, new Set(["a"]));
  const actions = diffProjectChanges(rebased, next);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].type, "element:upsert");
  assert.equal(actions[0].element.id, "a");
});

test("rebaseForRetries makes a failed delete show up as a removal again", () => {
  // Local state no longer has "a", but its delete failed on the server.
  const next = { title: "T", paper: "#fffdf7", guides: true, cover: null, elements: [{ id: "b", x: 2 }] };
  const rebased = rebaseForRetries(next, next, new Set(["a"]));
  const deletes = diffProjectChanges(rebased, next).filter((a) => a.type === "element:delete");
  assert.deepEqual(deletes.map((a) => a.id), ["a"]);
});

test("rebaseForRetries returns the baseline unchanged without retries", () => {
  const base = { title: "T", paper: "#fffdf7", guides: true, cover: null, elements: [{ id: "a" }] };
  assert.equal(rebaseForRetries(base, base, new Set()), base);
  assert.equal(rebaseForRetries(null, base, new Set(["a"])), null);
});

test("mergePending keeps unsent local edits on top of remote changes", () => {
  const project = (elements, paper = "#ffffff") => ({ title: "T", paper, guides: true, cover: {}, elements });
  const el = (id, text = "", x = 0) => ({ id, text, x });
  const base = project([el("a"), el("b"), el("c")]);
  const local = project([el("a", "mine"), el("c"), el("new")]);
  const remote = project([el("a", "", 50), el("b"), el("c", "theirs"), el("friend")], "#000000");
  const merged = mergePending(base, local, remote);
  assert.equal(merged.paper, "#000000");
  assert.deepEqual(merged.elements.slice().sort((p, q) => p.id.localeCompare(q.id)), [
    el("a", "mine", 50), el("c", "theirs"), el("friend"), el("new")
  ]);
  // A remote reorder wins unless the order was changed here.
  const moved = mergePending(base, base, project([el("c"), el("a"), el("b")]));
  assert.deepEqual(moved.elements.map((e) => e.id), ["c", "a", "b"]);
  const mine = mergePending(base, project([el("b"), el("a"), el("c")]), base);
  assert.deepEqual(mine.elements.map((e) => e.id), ["b", "a", "c"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  createRoomStore,
  sanitizeRoomCode,
  sanitizeDisplayName,
  sanitizeColor,
  isAllowedWsOrigin,
  normalizeProject
} from "../lib/collab-rooms.js";
import { diffProjectChanges } from "../js/collab-diff.js";
import { normalizeElement, defaults } from "../js/model.js";

test("sanitizeRoomCode and sanitizeDisplayName enforce strict formats", () => {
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

test("isAllowedWsOrigin allows same-origin and loopback, blocks cross-site origins", () => {
  assert.equal(isAllowedWsOrigin({ headers: { host: "example.com", origin: "https://example.com" } }), true);
  assert.equal(isAllowedWsOrigin({ headers: { "x-forwarded-host": "app.run.app", host: "127.0.0.1:3000", origin: "https://app.run.app" } }), true);
  assert.equal(isAllowedWsOrigin({ headers: { host: "localhost:3000", origin: "http://127.0.0.1:3000" } }), true);
  assert.equal(isAllowedWsOrigin({ headers: { host: "app.run.app", origin: "https://evil.example" } }), false);
  assert.equal(isAllowedWsOrigin({ headers: { host: "app.run.app", origin: "javascript:alert(1)" } }), false);
  assert.equal(isAllowedWsOrigin({ headers: { host: "app.run.app", origin: "not-a-url" } }), false);
});

test("room lifecycle: create, join, participant cap, leave, and idle TTL pruning", () => {
  const store = createRoomStore({ maxRooms: 2, maxParticipants: 2, idleTtlMs: 1000 });
  const created = store.createRoom("u-1", { name: "Anna", color: "#7957c8", project: defaults }, 100);
  assert.equal(created.ok, true);
  assert.match(created.room.code, /^[A-Z2-9]{6}$/);

  const joined = store.joinRoom(created.room.code, "u-2", { name: "Ben" }, 120);
  assert.equal(joined.ok, true);
  assert.equal(created.room.participants.size, 2);

  const rejectedFull = store.joinRoom(created.room.code, "u-3", { name: "Carla" }, 130);
  assert.equal(rejectedFull.ok, false);
  assert.match(rejectedFull.error, /voll/i);

  const missing = store.joinRoom("AAAAAA", "u-3", { name: "Carla" }, 140);
  assert.equal(missing.ok, false);

  store.leaveRoom(created.room.code, "u-1", 150);
  store.leaveRoom(created.room.code, "u-2", 200);
  assert.equal(created.room.participants.size, 0);
  assert.equal(store.pruneIdleRooms(900), 0);
  assert.equal(store.pruneIdleRooms(1500), 1);
  assert.equal(store.getRoom(created.room.code), null);
});

test("server-authoritative actions are idempotent and sanitize untrusted payloads", () => {
  const store = createRoomStore();
  const created = store.createRoom("u-1", { name: "Anna", project: defaults });
  const code = created.room.code;
  store.joinRoom(code, "u-2", { name: "Ben" });

  const el1 = normalizeElement({ id: "el-a", type: "flap", text: "Vorderseite", x: 120, y: 80 }, false);
  const resCreate = store.applyAction(code, "u-1", { type: "element:upsert", element: el1 });
  assert.equal(resCreate.ok, true);
  assert.equal(created.room.project.elements.length, 1);

  // Applying the same create/upsert twice must NOT duplicate the element.
  const resDup = store.applyAction(code, "u-1", { type: "element:upsert", element: Object.assign({}, el1, { text: "Geändert" }) });
  assert.equal(resDup.ok, true);
  assert.equal(created.room.project.elements.length, 1);
  assert.equal(created.room.project.elements[0].text, "Geändert");

  // Unknown or prototype-polluting types are rejected.
  const badType = store.applyAction(code, "u-1", { type: "element:upsert", element: { id: "el-bad", type: "__proto__" } });
  assert.equal(badType.ok, false);

  // Selection and cursor clamping.
  const sel = store.applyAction(code, "u-2", { type: "selection:change", selectedId: "el-a" });
  assert.equal(sel.ok, true);
  assert.equal(sel.broadcast.selectedId, "el-a");

  const cur = store.applyAction(code, "u-2", { type: "cursor:move", x: 9999, y: -500, visible: true });
  assert.equal(cur.ok, true);
  assert.equal(cur.broadcast.x, 1020);
  assert.equal(cur.broadcast.y, -20);

  // Deleting element clears remote selection and is idempotent on repeat delete.
  const del1 = store.applyAction(code, "u-1", { type: "element:delete", id: "el-a" });
  assert.equal(del1.ok, true);
  assert.equal(created.room.project.elements.length, 0);
  assert.equal(created.room.participants.get("u-2").selectedId, null);

  const del2 = store.applyAction(code, "u-1", { type: "element:delete", id: "el-a" });
  assert.equal(del2.ok, true);
  assert.equal(del2.broadcast, null);

  // Cover sanitization strips unsafe image URLs.
  const cov = store.applyAction(code, "u-1", {
    type: "cover:update",
    cover: { mode: "image", image: "data:image/svg+xml;base64,PHN2Zz4=", drawing: "javascript:alert(1)" }
  });
  assert.equal(cov.ok, true);
  assert.equal(cov.broadcast.cover.image, null);
  assert.equal(cov.broadcast.cover.drawing, null);
});

test("diffProjectChanges emits minimal delta operations for meta, elements, reorder, and bulk replace", () => {
  const el1 = normalizeElement({ id: "el-1", type: "flap", text: "A" }, false);
  const el2 = normalizeElement({ id: "el-2", type: "note", text: "B" }, false);
  const base = normalizeProject({ title: "Team", paper: "#fffdf7", guides: true, elements: [el1, el2] });

  // Meta-only change
  const metaNext = Object.assign({}, base, { paper: "#eef4fa" });
  const metaDiff = diffProjectChanges(base, metaNext);
  assert.equal(metaDiff.length, 1);
  assert.equal(metaDiff[0].type, "project:meta");
  assert.equal(metaDiff[0].paper, "#eef4fa");

  // Single element update
  const updEl1 = Object.assign({}, el1, { text: "A2" });
  const updDiff = diffProjectChanges(base, Object.assign({}, base, { elements: [updEl1, el2] }));
  assert.equal(updDiff.length, 1);
  assert.equal(updDiff[0].type, "element:upsert");
  assert.equal(updDiff[0].element.id, "el-1");

  // Reorder only
  const reorderDiff = diffProjectChanges(base, Object.assign({}, base, { elements: [el2, el1] }));
  assert.equal(reorderDiff.length, 1);
  assert.equal(reorderDiff[0].type, "element:reorder");
  assert.deepEqual(reorderDiff[0].order, ["el-2", "el-1"]);

  // Delete single element
  const delDiff = diffProjectChanges(base, Object.assign({}, base, { elements: [el2] }));
  assert.equal(delDiff.length, 1);
  assert.equal(delDiff[0].type, "element:delete");
  assert.equal(delDiff[0].id, "el-1");

  // Bulk import falls back to atomic project:replace
  const many = Array.from({ length: 12 }, (_, i) => normalizeElement({ id: "bulk-" + i, type: "note" }, false));
  const bulkDiff = diffProjectChanges(base, Object.assign({}, base, { elements: many }));
  assert.equal(bulkDiff.length, 1);
  assert.equal(bulkDiff[0].type, "project:replace");
});

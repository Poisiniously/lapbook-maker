import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { resolvePublicAsset } from "../lib/static-policy.js";
import { clamp, sanitizeExportFilename, isQuotaExceededError, storageErrorLabel } from "../js/util.js";
import { normalizeElement, migrateType, escapeHtml, historySignature } from "../js/model.js";
import { templates } from "../js/data.js";
import { bookletLeafCount } from "../js/render.js";

const ROOT = "/app/lapbook-root";

test("resolvePublicAsset blocks encoded and direct server/package/node_modules paths", () => {
  const blocked = [
    "/server.js",
    "/server%2Ejs",
    "/server%2ejs",
    "/package.json",
    "/package%2Ejson",
    "/package-lock.json",
    "/bun.lock",
    "/node_modules/express/package.json",
    "/node_modules%2Fexpress/package.json",
    "/node_modules%2fexpress%2fpackage.json",
    "/.env",
    "/.github/workflows/version.yml",
    "/js/../server.js",
    "/js/%2e%2e/server.js",
    "/fonts/../package.json",
    "/lib/static-policy.js",
    "/tests/core.test.js",
    "/js/not-a-script.json",
    "/unknown-route"
  ];
  for (const urlPath of blocked) {
    assert.equal(resolvePublicAsset(urlPath, ROOT).status, 404, `Expected 404 for ${urlPath}`);
  }
});

test("resolvePublicAsset rejects dot and traversal segments even when targeting public files", () => {
  const blocked = [
    "/../index.html",
    "/./index.html",
    "/js/..",
    "/js/../index.html",
    "/.git/../index.html",
    "/%2e%2e/app.js",
    "/%2e/styles.css",
    "/js/./stage.js"
  ];
  for (const urlPath of blocked) {
    assert.equal(resolvePublicAsset(urlPath, ROOT).status, 404, `Expected 404 for ${urlPath}`);
  }
});

test("resolvePublicAsset returns 400 for malformed encoding or NUL/backslash paths", () => {
  assert.equal(resolvePublicAsset("/%E0%A4%A", ROOT).status, 400);
  assert.equal(resolvePublicAsset("/index.html%00.js", ROOT).status, 400);
  assert.equal(resolvePublicAsset("/js\\stage.js", ROOT).status, 400);
});

test("resolvePublicAsset allows expected public assets and marks fonts immutable", () => {
  const indexRes = resolvePublicAsset("/", ROOT);
  assert.equal(indexRes.status, 200);
  assert.equal(indexRes.filePath, path.resolve(ROOT, "index.html"));
  assert.equal(indexRes.immutable, false);

  const jsRes = resolvePublicAsset("/js/stage.js", ROOT);
  assert.equal(jsRes.status, 200);
  assert.equal(jsRes.filePath, path.resolve(ROOT, "js", "stage.js"));
  assert.equal(jsRes.immutable, false);

  const fontRes = resolvePublicAsset("/fonts/jetbrains-mono-latin-400-normal.woff2", ROOT);
  assert.equal(fontRes.status, 200);
  assert.equal(fontRes.filePath, path.resolve(ROOT, "fonts", "jetbrains-mono-latin-400-normal.woff2"));
  assert.equal(fontRes.immutable, true);
});

test("sanitizeExportFilename preserves German umlauts and sharp s", () => {
  assert.equal(sanitizeExportFilename("Lapbook für Klasse 5"), "lapbook-für-klasse-5");
  assert.equal(sanitizeExportFilename("Ökologie & Straße (Übung)"), "ökologie-straße-übung");
  assert.equal(sanitizeExportFilename("   !!!   "), "lapbook");
  assert.equal(sanitizeExportFilename(""), "lapbook");
});

test("storageErrorLabel differentiates quota errors from blocked storage", () => {
  assert.equal(isQuotaExceededError({ name: "QuotaExceededError" }), true);
  assert.equal(storageErrorLabel({ name: "QuotaExceededError" }), "Speicher voll");
  assert.equal(isQuotaExceededError({ name: "SecurityError" }), false);
  assert.equal(storageErrorLabel({ name: "SecurityError" }), "Speichern blockiert");
});

test("model normalization clamps dimensions, keeps square types square, and migrates legacy types", () => {
  assert.equal(clamp(150, 0, 100), 100);
  assert.equal(migrateType("pocket4"), "pocket");
  assert.equal(migrateType("fan2"), "flipflap");
  assert.equal(migrateType("accordion"), "foldstrip");
  assert.equal(escapeHtml('<script>"&\'</script>'), "&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");

  const flower = normalizeElement({ type: "flower", w: 220, h: 120, x: 950, y: 950 }, true);
  assert.equal(flower.w, 220);
  assert.equal(flower.h, 220);
  assert.equal(flower.x, 780);
  assert.equal(flower.y, 480);

  assert.equal(bookletLeafCount(1), 1);
  assert.equal(bookletLeafCount(4), 2);
  assert.equal(bookletLeafCount(5), 3);
});

test("historySignature ignores open, openPanels, and page changes", () => {
  const closed = JSON.stringify({
    title: "Mein Lapbook",
    elements: [
      normalizeElement({ id: "el-1", type: "booklet", open: false, page: 0, openPanels: [] }, false),
      normalizeElement({ id: "el-2", type: "flower", open: false, openPanels: [] }, false)
    ]
  });
  const opened = JSON.stringify({
    title: "Mein Lapbook",
    elements: [
      normalizeElement({ id: "el-1", type: "booklet", open: true, page: 2, openPanels: [] }, false),
      normalizeElement({ id: "el-2", type: "flower", open: true, openPanels: [0, 1, 2, 3, 4] }, false)
    ]
  });
  const textChanged = JSON.stringify({
    title: "Mein Lapbook",
    elements: [
      normalizeElement({ id: "el-1", type: "booklet", text: "Geändert", open: true, page: 2, openPanels: [] }, false),
      normalizeElement({ id: "el-2", type: "flower", open: true, openPanels: [0, 1, 2, 3, 4] }, false)
    ]
  });

  assert.equal(historySignature(closed), historySignature(opened));
  assert.notEqual(historySignature(closed), historySignature(textChanged));
});

test("normalizeElement is idempotent across all template types", () => {
  for (const [type, template] of Object.entries(templates)) {
    const first = normalizeElement(Object.assign({}, template, { x: 120, y: 100 }), true);
    const second = normalizeElement(JSON.parse(JSON.stringify(first)), false);
    assert.deepEqual(second, first, `Expected normalizeElement to be idempotent for ${type}`);
    assert.equal(JSON.stringify(second), JSON.stringify(first), `Expected stable JSON serialization for ${type}`);
  }
});

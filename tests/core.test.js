import test from "node:test";
import { packProject, unpackProject, prunePictures, pictureCount } from "../js/pictures.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolvePublicAsset } from "../lib/static-policy.js";
import { clamp, sanitizeExportFilename, isQuotaExceededError, storageErrorLabel } from "../js/util.js";
import { isOutsideStage, normalizeElement, normalizeCover, migrateType, escapeHtml, historySignature, maxPartsFor, defaultPartLabel } from "../js/model.js";
import { templates, templateInfo, typeName, squareTypes, multiPartCounts, minPartCounts } from "../js/data.js";
import { bookletLeafCount, foldFlapTypes } from "../js/render.js";
import { fitPoints, shapePoints, tintColor, shadeColor, polygonClipPath } from "../js/shapes.js";
import { templateFor, layoutPages, wrapLines, PAGE, MM } from "../js/print-templates.js";
import { parseVersionInfo, formatBuildDate } from "../js/version-info.js";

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
    "/firestore.rules",
    "/firebase-blueprint.json",
    "/security_spec.md",
    "/eslint.config.mjs",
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

  const firebaseCfgRes = resolvePublicAsset("/firebase-applet-config.json", ROOT);
  assert.equal(firebaseCfgRes.status, 200);
  assert.equal(firebaseCfgRes.filePath, path.resolve(ROOT, "firebase-applet-config.json"));
  assert.equal(firebaseCfgRes.immutable, false);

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
  assert.equal(flower.x, 950);
  assert.equal(flower.y, 699);

  assert.equal(bookletLeafCount(1), 1);
  assert.equal(bookletLeafCount(4), 2);
  assert.equal(bookletLeafCount(5), 3);
});

test("normalizeElement derives open from openPanels for flap types", () => {
  const partial = normalizeElement({ id: "el-1", type: "flower", open: true, openPanels: [0, 1] }, false);
  assert.equal(partial.open, false);
  const all = normalizeElement({ id: "el-2", type: "flower", open: false, openPanels: [0, 1, 2, 3, 4] }, false);
  assert.equal(all.open, true);
  // Out-of-range indices are dropped before counting.
  const stale = normalizeElement({ id: "el-3", type: "foldcross", open: true, openPanels: [0, 1, 2, 9] }, false);
  assert.equal(stale.open, false);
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

test("all 24 templates have complete templateInfo, typeName, and valid squareTypes defaults", () => {
  const types = Object.keys(templates);
  assert.equal(types.length, 24);
  for (const type of types) {
    assert.notEqual(typeName(type), "Element", `Expected explicit German typeName for ${type}`);
    const info = templateInfo[type];
    assert.ok(info && info.what && Array.isArray(info.steps) && info.steps.length > 0 && info.tip, `Expected complete templateInfo for ${type}`);
    if (squareTypes.has(type)) {
      assert.equal(templates[type].w, templates[type].h, `Expected square default dimensions for ${type}`);
      const stretched = normalizeElement({ type, w: 200, h: 120 }, true);
      assert.equal(stretched.w, 200);
      assert.equal(stretched.h, 200);
    }
  }
  assert.ok(squareTypes.has("foldcross"));
  assert.ok(squareTypes.has("foldheart"));
  assert.ok(squareTypes.has("circle"));
  assert.ok(foldFlapTypes.has("flipflap"));
});

test("maxPartsFor and defaultPartLabel enforce craft-valid bounds and type-specific labels", () => {
  assert.equal(maxPartsFor("booklet"), 8);
  assert.equal(maxPartsFor("fan1"), 8);
  assert.equal(maxPartsFor("foldcross"), 4);
  assert.equal(maxPartsFor("foldheart"), 4);
  assert.equal(maxPartsFor("envelope"), 5);
  assert.equal(maxPartsFor("stepbook"), 7);
  assert.equal(normalizeElement({ type: "stepbook", page: 99 }, false).page, 4);
  assert.equal(normalizeElement({ type: "envelope", openPanels: [0, 1, 2, 3] }, false).open, true);
  assert.equal(maxPartsFor("pullstrip"), 5);
  assert.equal(normalizeElement({ type: "pullstrip", page: 99 }, false).page, 4);
  assert.equal(maxPartsFor("hexfold"), 4);
  assert.equal(maxPartsFor("pocket"), 10);
  assert.equal(maxPartsFor("foldstrip"), 10);
  assert.equal(maxPartsFor("wheel"), 12);
  assert.equal(maxPartsFor("flower"), 12);
  assert.equal(maxPartsFor("flipflap"), 12);

  for (const type of Object.keys(multiPartCounts)) {
    const min = minPartCounts[type] || 1;
    const max = maxPartsFor(type);
    const over = normalizeElement({ type, parts: Array.from({ length: 20 }, (_, i) => `P${i}`) }, true);
    assert.equal(over.parts.length, max, `Expected ${type} parts to clamp to ${max}`);
    const under = normalizeElement({ type, parts: [] }, true);
    assert.ok(under.parts.length >= min, `Expected ${type} parts to pad to at least ${min}`);
  }

  assert.equal(defaultPartLabel("flipflap", 2), "Klappe 3\nText 3");
  assert.equal(defaultPartLabel("booklet", 0), "Innenseite Deckel");
  assert.equal(defaultPartLabel("booklet", 1), "Seite 1");
  assert.equal(defaultPartLabel("hexfold", 0), "Innenseite oben");
  assert.equal(defaultPartLabel("hexfold", 1), "Innenseite unten");
  assert.equal(defaultPartLabel("hexfold", 2), "Innenseite unten 2");
  assert.equal(defaultPartLabel("pocket", 0), "Karte 1");
  assert.equal(defaultPartLabel("flower", 0), "Blatt 1");
  assert.equal(defaultPartLabel("wheel", 0), "Thema 1");
  assert.equal(defaultPartLabel("fan1", 0), "Thema 1");
  assert.equal(defaultPartLabel("foldcross", 0), "Klappe 1");
});

test("wheel decouples spin from outer rotation and historySignature ignores spin", () => {
  const wheel0 = normalizeElement({ id: "w-1", type: "wheel", rotation: 30, spin: 0 }, false);
  const wheel2 = normalizeElement({ id: "w-1", type: "wheel", rotation: 30, spin: 2 }, false);
  const wheelWrapped = normalizeElement({ id: "w-1", type: "wheel", rotation: 30, spin: -1 }, false);
  const wheelRotated = normalizeElement({ id: "w-1", type: "wheel", rotation: 45, spin: 0 }, false);

  assert.equal(wheel0.rotation, 30);
  assert.equal(wheel0.spin, 0);
  assert.equal(wheel2.spin, 2);
  assert.equal(wheelWrapped.spin, 3);
  assert.equal(historySignature(JSON.stringify(wheel0)), historySignature(JSON.stringify(wheel2)));
  assert.notEqual(historySignature(JSON.stringify(wheel0)), historySignature(JSON.stringify(wheelRotated)));
});

test("centerSides and centerSidesAuto are scoped exclusively to flower", () => {
  const flower = normalizeElement({ type: "flower", centerSidesAuto: false, centerSides: 7 }, true);
  assert.equal(flower.centerSidesAuto, false);
  assert.equal(flower.centerSides, 7);

  for (const type of Object.keys(templates)) {
    if (type === "flower") continue;
    const item = normalizeElement({ type, centerSides: 6, centerSidesAuto: true }, true);
    assert.equal(item.centerSides, undefined, `Expected centerSides undefined on ${type}`);
    assert.equal(item.centerSidesAuto, undefined, `Expected centerSidesAuto undefined on ${type}`);
  }
});

test("normalizeElement guards unknown types, fixes legacy empty secondary, and swaps horizontal foldstrip defaults", () => {
  assert.throws(() => normalizeElement({ type: "nonexistent" }, true), /Unbekannter Elementtyp/);

  const legacyAcc = normalizeElement({ type: "accordion", text: "Start", secondary: "" }, true);
  assert.equal(legacyAcc.type, "foldstrip");
  assert.equal(legacyAcc.dir, "horizontal");
  assert.equal(legacyAcc.parts[0], "Start");
  assert.equal(legacyAcc.parts[1], "Seite 2");
  assert.equal(legacyAcc.w, 320);
  assert.equal(legacyAcc.h, 200);

  const explicitHoriz = normalizeElement({ type: "foldstrip", dir: "horizontal", w: 400, h: 180 }, true);
  assert.equal(explicitHoriz.w, 400);
  assert.equal(explicitHoriz.h, 180);

  const legacyFan2 = normalizeElement({ type: "fan2" }, true);
  assert.equal(legacyFan2.type, "flipflap");
  const legacyPocket4 = normalizeElement({ type: "pocket4" }, true);
  assert.equal(legacyPocket4.type, "pocket");
});

test("shapes.js fitPoints scales uniformly and preserves symmetry for hexagon and star", () => {
  const hexPts = shapePoints({ type: "hexagon", points: 6, w: 145, h: 145 });
  assert.equal(hexPts.length, 6);
  const xs = hexPts.map((p) => p[0]);
  const ys = hexPts.map((p) => p[1]);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  // Regular flat-top hexagon has height/width = sqrt(3)/2 ≈ 0.8660
  assert.ok(Math.abs(height / width - Math.sqrt(3) / 2) < 0.001, `Expected regular hexagon ratio, got ${height / width}`);

  const fitted = fitPoints([[0, 0], [2, 0], [2, 1], [0, 1]]);
  assert.deepEqual(fitted, [[0, 25], [100, 25], [100, 75], [0, 75]]);

  assert.equal(tintColor("#000000", 0.5), "#808080");
  assert.equal(shadeColor("#ffffff", 0.5), "#808080");
  assert.ok(polygonClipPath(5).startsWith("polygon("));
});

test("normalizeElement rejects Object.prototype property names as unknown types", () => {
  for (const protoKey of ["toString", "constructor", "__proto__", "valueOf", "hasOwnProperty", "isPrototypeOf"]) {
    assert.throws(() => normalizeElement({ type: protoKey }, true), /Unbekannter Elementtyp/, `Expected throw for ${protoKey}`);
  }
});

test("wheel spin normalizes non-finite values to 0 and preserves idempotency", () => {
  for (const badSpin of [Infinity, -Infinity, NaN, "not-a-number"]) {
    const wheel = normalizeElement({ type: "wheel", spin: badSpin }, true);
    assert.equal(wheel.spin, 0);
    assert.deepEqual(normalizeElement(JSON.parse(JSON.stringify(wheel)), false), wheel);
  }
});

test("legacy leporello, foldsheet, and accordion with empty or omitted secondary produce default part labels and stay idempotent", () => {
  const cases = [
    { type: "leporello", secondary: "" },
    { type: "leporello" },
    { type: "foldsheet" },
    { type: "accordion", text: null, secondary: "" }
  ];
  for (const input of cases) {
    const first = normalizeElement(input, true);
    assert.equal(first.type, "foldstrip");
    assert.deepEqual(first.parts, ["Seite 1", "Seite 2"]);
    assert.equal(first.secondary, "Seite 1|Seite 2");
    const second = normalizeElement(JSON.parse(JSON.stringify(first)), false);
    assert.deepEqual(second, first);
  }
});

test("tintColor and shadeColor safely handle invalid hex inputs and out-of-range amounts", () => {
  for (const badHex of [null, undefined, "", "#fff", "#gggggg", "red", 123]) {
    assert.equal(tintColor(badHex, 0.5), "#000000");
    assert.equal(shadeColor(badHex, 0.5), "#000000");
  }
  assert.match(tintColor("#336699", NaN), /^#[0-9a-f]{6}$/);
  assert.match(shadeColor("#336699", 5), /^#[0-9a-f]{6}$/);
  assert.match(tintColor("#336699", -2), /^#[0-9a-f]{6}$/);
});

test("normalizeElement allows partial overhang, and isOutsideStage detects full exits", () => {
  const item = normalizeElement({ type: "note", w: 200, h: 100, x: -150, y: 650 }, true);
  assert.equal(item.x, -150);
  assert.equal(item.y, 650);
  assert.deepEqual(normalizeElement(JSON.parse(JSON.stringify(item)), false), item);
  assert.equal(isOutsideStage(item), false);
  assert.equal(isOutsideStage({ x: -200, y: 0, w: 200, h: 100 }), true);
  assert.equal(isOutsideStage({ x: 1000, y: 0, w: 200, h: 100 }), true);
  assert.equal(isOutsideStage({ x: 0, y: -100, w: 200, h: 100 }), true);
  assert.equal(isOutsideStage({ x: 0, y: 700, w: 200, h: 100 }), true);
  assert.equal(isOutsideStage({ x: 800, y: 600, w: 300, h: 200 }), false);
});

test("normalizeCover defaults invalid values and allows only safe raster image data URLs", () => {
  assert.deepEqual(normalizeCover(null), { mode: "draw", drawing: null, image: null, imageFit: "cover" });

  const png = "data:image/png;base64,iVBORw0KGgo=";
  const webp = "data:image/webp;base64,UklGRh4AAABXRUJQ";
  assert.deepEqual(normalizeCover({ mode: "image", drawing: png, image: webp, imageFit: "contain" }), {
    mode: "image",
    drawing: png,
    image: webp,
    imageFit: "contain"
  });

  const unsafe = normalizeCover({
    mode: "unknown",
    drawing: "data:image/svg+xml;base64,PHN2Zz4=",
    image: "javascript:alert(1)",
    imageFit: "stretch"
  });
  assert.deepEqual(unsafe, { mode: "draw", drawing: null, image: null, imageFit: "cover" });
});

test("normalizeElement sanitizes photo image data URLs and imageFit", () => {
  const validImg = "data:image/png;base64,iVBORw0KGgo=";
  const photo = normalizeElement({ type: "photo", image: validImg, imageFit: "contain", text: "Unser Baum" }, true);
  assert.equal(photo.image, validImg);
  assert.equal(photo.imageFit, "contain");
  assert.equal(photo.text, "Unser Baum");

  const unsafePhoto = normalizeElement({ type: "photo", image: "data:image/svg+xml;base64,PHN2Zz4=", imageFit: "fill" }, true);
  assert.equal(unsafePhoto.image, null);
  assert.equal(unsafePhoto.imageFit, "cover");

  const note = normalizeElement({ type: "note", image: validImg }, true);
  assert.equal(note.image, undefined);
  assert.equal(note.imageFit, undefined);
});


test("parseVersionInfo keeps only a hex sha and a parseable build time", () => {
  const good = parseVersionInfo({ sha: " c570616f80e32fdfc0844a901d512053c8966c1b ", builtAt: "2026-12-13T00:31:00Z", version: "1.0.0" });
  assert.equal(good.sha, "c570616f80e32fdfc0844a901d512053c8966c1b");
  assert.equal(good.builtAt, "2026-12-13T00:31:00Z");
  assert.equal(good.version, "1.0.0");

  const bad = parseVersionInfo({ sha: "<script>alert(1)</script>", builtAt: "not a date" });
  assert.equal(bad.sha, "");
  assert.equal(bad.builtAt, "");
  assert.deepEqual(parseVersionInfo(null), { sha: "", builtAt: "", version: "" });
});

test("formatBuildDate shows Berlin time and returns empty for invalid input", () => {
  // 00:31 UTC is 01:31 in Berlin during winter time.
  const text = formatBuildDate("2026-12-13T00:31:00Z");
  assert.match(text, /2026/);
  assert.match(text, /01:31/);
  assert.equal(formatBuildDate(""), "");
  assert.equal(formatBuildDate("nope"), "");
  assert.equal(formatBuildDate(undefined), "");
});

test("print templates use real size, omit text by default and fit on A4", () => {
  const flap = normalizeElement({ type: "flap", w: 190, h: 150 }, true);
  const [piece] = templateFor(flap);
  assert.equal(piece.w, 190 * MM);
  assert.equal(piece.fold.length, 1);
  assert.deepEqual(piece.texts, []);
  assert.equal(templateFor(flap, { withText: true }).length, 2);
  const big = normalizeElement({ type: "banner", w: 600, h: 500 }, true);
  for (const entry of layoutPages([flap, big], {}).flatMap((page) => page.items)) {
    assert.ok(entry.x + entry.boxW <= PAGE.w + 0.01);
    assert.ok(entry.y + entry.boxH + PAGE.label <= PAGE.h + 0.01);
  }
  assert.deepEqual(wrapLines("abc def ghi", 7), ["abc def", "ghi"]);
});

test("every folding book has a print pattern whose pieces fit on the page", () => {
  const types = ["booklet", "foldstrip", "stepbook", "matchbook", "flipflap", "foldcross", "hexfold", "envelope"];
  for (const type of types) {
    const item = normalizeElement({ ...templates[type], id: "a" }, true);
    for (const withText of [false, true]) {
      const pages = layoutPages([item], { withText });
      assert.ok(pages.length > 0, type);
      for (const entry of pages.flatMap((page) => page.items)) {
        assert.ok(entry.scale > 0.999, type + " is printed at real size");
        assert.ok(!entry.cut.join("").includes("NaN"), type);
      }
    }
  }
  const long = normalizeElement({ type: "foldstrip", parts: Array(10).fill("x") }, true);
  assert.ok(templateFor(long).length > 1);
});

test("every element type has a print pattern", () => {
  for (const type of Object.keys(templates)) {
    const item = normalizeElement({ ...templates[type], id: "a" }, true);
    const pieces = templateFor(item, { withText: true });
    assert.ok(pieces.length > 0, type);
    for (const entry of pieces) {
      const drawing = entry.cut.concat(entry.fold, entry.thin, entry.marks).join("");
      assert.ok(!drawing.includes("NaN") && !drawing.includes("undefined"), type);
      assert.ok(entry.w > 0 && entry.h > 0, type);
    }
  }
});

test("undo snapshots store each picture once and give it back", function () {
  const picture = "data:image/png;base64," + "A".repeat(1000);
  const project = { cover: { drawing: picture }, elements: [{ type: "photo", image: picture, text: "img:1" }] };
  const packed = packProject(project);
  assert.ok(packed.length < 200);
  assert.equal(pictureCount(), 1);
  assert.deepEqual(unpackProject(packed), project);
  prunePictures([packed]);
  assert.equal(pictureCount(), 1);
  prunePictures([]);
  assert.equal(pictureCount(), 0);
});

test("the service worker stores every file the app needs", () => {
  const root = new URL("../", import.meta.url);
  const read = (file) => fs.readFileSync(new URL(file, root), "utf8");
  const sw = read("sw.js");
  const files = [
    "styles.css",
    "app.js",
    "firebase-applet-config.json",
    ...fs.readdirSync(new URL("js", root)).map((name) => `js/${name}`),
    ...fs.readdirSync(new URL("icons", root)).map((name) => `icons/${name}`),
    ...fs.readdirSync(new URL("fonts", root)).filter((name) => name.endsWith(".woff2")).map((name) => `fonts/${name}`)
  ];
  for (const file of files) {
    assert.ok(sw.includes(`"${file}"`), `${file} is missing from sw.js`);
  }

  const imports = [...read("js/firebase.js").matchAll(/"(https:\/\/www\.gstatic\.com\/[^"]+)"/g)];
  for (const [, url] of imports) {
    assert.ok(sw.includes(`"${url.slice(url.lastIndexOf("/") + 1)}"`), `${url} is missing from sw.js`);
    assert.ok(sw.includes(`"${url.slice(0, url.lastIndexOf("/") + 1)}"`), `sw.js uses another Firebase version`);
  }
});

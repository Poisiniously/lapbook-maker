import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as espree from "espree";
import { en, guidesEn } from "../js/i18n-en.js";
import { templateInfo } from "../js/data.js";

const root = new URL("../", import.meta.url);
const read = function (path) { return readFileSync(new URL(path, root), "utf8"); };
const clean = function (text) { return text.replace(/\s+/g, " ").trim(); };

// Every string literal in the app code, with a flag for the first argument of t().
function literals(source) {
  const found = [];
  (function walk(node, parent) {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "Literal" && typeof node.value === "string") {
      found.push({ value: node.value, translated: parent.type === "CallExpression" && parent.callee.name === "t" });
    }
    if (node.type === "Property" && node.key.name === "templateInfo") return;
    if (node.type === "VariableDeclarator" && node.id.name === "templateInfo") return;
    Object.values(node).flat().forEach(function (child) { if (child && typeof child === "object") walk(child, node); });
  })(espree.parse(source, { ecmaVersion: "latest", sourceType: "module" }), {});
  return found;
}

// Text nodes and labels inside a piece of markup.
function markupTexts(html) {
  const texts = Array.from(html.matchAll(/>([^<>]+)</g), function (m) { return m[1]; })
    .concat(Array.from(html.matchAll(/ (?:title|aria-label|placeholder|content)="([^"]+)"/g), function (m) { return m[1]; }));
  return texts.map(function (text) { return clean(text.replace(/&amp;/g, "&")); }).filter(function (text) { return /[A-Za-zÄÖÜäöü]{3}/.test(text); });
}

const sources = readdirSync(new URL("js/", root)).filter(function (name) { return name.endsWith(".js") && !name.startsWith("i18n"); });

test("every translated string has an English version", function () {
  const missing = sources.flatMap(function (name) {
    return literals(read("js/" + name)).filter(function (l) { return l.translated && en[l.value.trim()] === undefined; }).map(function (l) { return name + ": " + l.value; });
  });
  assert.deepEqual(missing, []);
});

test("no German text bypasses the translation", function () {
  const missing = sources.flatMap(function (name) {
    return literals(read("js/" + name)).filter(function (l) { return !l.translated; }).flatMap(function (l) {
      const texts = l.value.includes("<") || /(title|aria-label)="/.test(l.value) ? markupTexts(l.value) : [clean(l.value)];
      return texts.filter(function (text) { return /[äöüÄÖÜß]/.test(text) && en[text] === undefined; }).map(function (text) { return name + ": " + text; });
    });
  });
  assert.deepEqual(missing, []);
});

test("the page markup is fully translated", function () {
  const html = read("index.html").replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const same = ["Lapbook Maker", "lapbook", "maker", "K4M9QP", "width=device-width, initial-scale=1"];
  const missing = markupTexts(html).filter(function (text) { return en[text] === undefined && !same.includes(text); });
  assert.deepEqual(missing, []);
});

test("every craft guide has an English version with the same steps", function () {
  Object.keys(templateInfo).forEach(function (type) {
    assert.ok(guidesEn[type], type);
    assert.equal(guidesEn[type].steps.length, templateInfo[type].steps.length, type);
  });
});

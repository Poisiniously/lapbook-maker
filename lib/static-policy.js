import path from "path";

const EXACT_ROOT_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/styles.css", "styles.css"],
  ["/datenschutz.html", "datenschutz.html"],
  ["/impressum.html", "impressum.html"],
  ["/app.js", "app.js"],
  ["/sw.js", "sw.js"],
  ["/firebase-applet-config.json", "firebase-applet-config.json"]
]);

const ALLOWED_SUBDIRS = new Map([
  ["js", { extensions: new Set([".js"]), immutable: false }],
  ["icons", { extensions: new Set([".svg", ".png"]), immutable: false }],
  ["fonts", { extensions: new Set([".woff2", ".woff", ".ttf", ".txt"]), immutable: true }]
]);

/**
 * Validates and resolves an incoming HTTP URL path against the strict public asset allowlist.
 * Returns:
 * - { status: 400 } on malformed percent-encoding or NUL bytes
 * - { status: 404 } for blocked, dotfile, traversal, or non-allowlisted paths
 * - { status: 200, filePath, immutable } for valid public assets confined inside rootDir
 */
export function resolvePublicAsset(rawPath, rootDir) {
  if (typeof rawPath !== "string" || !rawPath.startsWith("/")) {
    return { status: 400 };
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return { status: 400 };
  }

  if (decodedPath.includes("\0") || decodedPath.includes("\\")) {
    return { status: 400 };
  }

  const rawSegments = decodedPath.split("/").filter(Boolean);
  if (rawSegments.some((segment) => segment === "." || segment === ".." || segment.startsWith("."))) {
    return { status: 404 };
  }

  const normalized = path.posix.normalize(decodedPath);
  if (!normalized.startsWith("/") || normalized.startsWith("/..")) {
    return { status: 404 };
  }

  const segments = normalized.split("/").filter(Boolean);
  if (segments.some((segment) => segment === ".." || segment.startsWith("."))) {
    return { status: 404 };
  }

  const resolvedRoot = path.resolve(rootDir);

  if (EXACT_ROOT_FILES.has(normalized)) {
    const rel = EXACT_ROOT_FILES.get(normalized);
    const filePath = path.resolve(resolvedRoot, rel);
    if (!filePath.startsWith(resolvedRoot + path.sep)) {
      return { status: 404 };
    }
    return { status: 200, filePath, immutable: false };
  }

  if (segments.length >= 2 && ALLOWED_SUBDIRS.has(segments[0])) {
    const rule = ALLOWED_SUBDIRS.get(segments[0]);
    const ext = path.posix.extname(normalized).toLowerCase();
    if (!rule.extensions.has(ext)) {
      return { status: 404 };
    }
    const allowedDir = path.resolve(resolvedRoot, segments[0]);
    const filePath = path.resolve(resolvedRoot, ...segments);
    if (!filePath.startsWith(allowedDir + path.sep)) {
      return { status: 404 };
    }
    return { status: 200, filePath, immutable: rule.immutable };
  }

  return { status: 404 };
}

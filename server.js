import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { resolvePublicAsset } from "./lib/static-policy.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
    if (pkg && typeof pkg.version === "string" && pkg.version.trim()) return pkg.version.trim();
  } catch {
    // Unreadable package.json: no fallback version.
  }
  return null;
}

const PACKAGE_VERSION = readPackageVersion();

// version.json is written by the CI workflow on every push and is the only build info source.
// It is read per request, so a new deploy shows up without restarting the server.
async function readVersionInfo() {
  let parsed = null;
  try {
    parsed = JSON.parse(await fs.promises.readFile(path.join(__dirname, "version.json"), "utf8"));
  } catch {
    // Missing or unreadable, e.g. local dev before the workflow has run.
  }
  const data = parsed && typeof parsed === "object" ? parsed : {};
  const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
  return {
    sha: text(data.sha),
    builtAt: text(data.builtAt),
    version: PACKAGE_VERSION
  };
}

app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

app.get("/version.json", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(await readVersionInfo());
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

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Lapbook Maker running at http://0.0.0.0:${PORT}`);
});

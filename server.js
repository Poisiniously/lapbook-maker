import express from "express";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { resolvePublicAsset } from "./lib/static-policy.js";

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

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Lapbook Maker running at http://0.0.0.0:${PORT}`);
});

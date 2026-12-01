import express from "express";
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const BLOCKED_PATHS = new Set(["/server.js", "/package.json", "/package-lock.json"]);

function readVersionInfo() {
  let sha = "";
  try {
    sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8").trim();
  } catch {
    // Not a git checkout; fall back to version.json.
  }
  if (!sha) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(__dirname, "version.json"), "utf8"));
      if (parsed && typeof parsed.sha === "string") sha = parsed.sha.trim();
    } catch {
      // Ignore missing or unreadable version.json.
    }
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

app.use((req, res, next) => {
  if (BLOCKED_PATHS.has(req.path) || req.path.startsWith("/node_modules/")) {
    return res.status(404).end();
  }
  next();
});

app.get("/version.json", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(readVersionInfo());
});

app.use(express.static(__dirname, {
  dotfiles: "ignore",
  index: "index.html",
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader("Cache-Control", "no-store");
  }
}));

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Lapbook Maker running at http://0.0.0.0:${PORT}`);
});

// Pure helpers for the build badge in the header. The shape matches version.json.

import { lang } from "./i18n.js?v=modules-38";

const SHA_RE = /^[0-9a-f]{7,40}$/i;
const BUILD_DATE_FORMAT = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin"
});

export function parseVersionInfo(data) {
  const source = data && typeof data === "object" ? data : {};
  const sha = typeof source.sha === "string" ? source.sha.trim() : "";
  const builtAt = typeof source.builtAt === "string" ? source.builtAt.trim() : "";
  const version = typeof source.version === "string" ? source.version.trim() : "";
  return {
    sha: SHA_RE.test(sha) ? sha : "",
    builtAt: builtAt && !Number.isNaN(Date.parse(builtAt)) ? builtAt : "",
    version
  };
}

// Formats an ISO timestamp for the UI language, in Berlin time. Returns "" if it cannot be parsed.
export function formatBuildDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return BUILD_DATE_FORMAT.format(date);
}

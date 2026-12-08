// Pure helpers for the Preparation page (viewer + prep checklist). No Node
// imports: client components use these, so they must bundle for the browser.
// Server-only path/file helpers live in safe-path.mjs and json-file.mjs.

/** Markdown task items (`- [ ] text` / `- [x] text`) in a document. */
export function parseTaskItems(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/);
    if (m) out.push({ text: m[2], done: m[1] !== " " });
  }
  return out;
}

/** Stable key for a ticked item: file + (trimmed, capped) text. */
export function tickKey(file, text) {
  return `${file}::${String(text).trim().slice(0, 120)}`;
}

/** Done count; a saved tick overrides what the markdown itself says. */
export function countDone(file, items, ticks) {
  return items.filter((i) => ticks[tickKey(file, i.text)] ?? i.done).length;
}

export const MAX_TASK_TEXT = 300;
export const MAX_TASK_ID = 40;
export const MAX_TASKS_PER_COMPANY = 200;
export const MAX_COMPANIES = 500;
export const MAX_TICKS = 5000;
/** A company key or a tick key (`file::text`, text cut to 120) longer than this is refused. */
export const MAX_KEY = 512;

/**
 * The most a saved progress state may weigh: its compact JSON, in UTF-8 bytes,
 * the same bytes the viewer sends. Measured, not derived from the counts
 * above, because a character can take 1 to 6 bytes once encoded and escaped.
 * 8 MiB is about 25,000 full-length ASCII tasks, or 9,000 in CJK.
 */
export const PROGRESS_STATE_MAX_BYTES = 8 * 1024 * 1024;

/**
 * The body cap for /api/prep-progress: the state limit plus room for the edit
 * that a save carries. A state the PUT accepted is at most
 * PROGRESS_STATE_MAX_BYTES, so the GET can always send it back.
 */
export const PROGRESS_MAX_BYTES = PROGRESS_STATE_MAX_BYTES + 1024 * 1024;

/** Compact JSON size of a state, in UTF-8 bytes. */
export function progressBytes(state) {
  return new TextEncoder().encode(JSON.stringify(state)).length;
}

/** True when a saved task is longer than the limit. The API refuses such input
 *  instead of shortening it, so a save never loses part of what the user typed. */
export function hasOversizedTask(raw) {
  const tasks = raw && typeof raw === "object" && raw.tasks && typeof raw.tasks === "object" ? Object.values(raw.tasks) : [];
  return tasks.some((list) => Array.isArray(list) && list.some((t) => t && typeof t.text === "string" && t.text.length > MAX_TASK_TEXT));
}

/** True when a company or tick key is longer than MAX_KEY. Refused, like a long task. */
export function hasOversizedKey(raw) {
  if (!raw || typeof raw !== "object") return false;
  const keys = (o) => (o && typeof o === "object" && !Array.isArray(o) ? Object.keys(o) : []);
  return [...keys(raw.ticks), ...keys(raw.tasks)].some((k) => k.length > MAX_KEY);
}

/** Coerce untrusted JSON into { ticks, tasks }. Never throws. */
export function normalizeProgress(raw) {
  const out = { ticks: {}, tasks: {} };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  if (raw.ticks && typeof raw.ticks === "object" && !Array.isArray(raw.ticks)) {
    for (const [k, v] of Object.entries(raw.ticks).slice(0, MAX_TICKS)) if (typeof v === "boolean" && k !== "__proto__" && k.length <= MAX_KEY) out.ticks[k] = v;
  }
  if (raw.tasks && typeof raw.tasks === "object" && !Array.isArray(raw.tasks)) {
    for (const [company, list] of Object.entries(raw.tasks).slice(0, MAX_COMPANIES)) {
      if (!Array.isArray(list) || company === "__proto__" || company.length > MAX_KEY) continue; // never let a key reach the prototype
      out.tasks[company] = list
        .filter((t) => t && typeof t.id === "string" && typeof t.text === "string")
        .slice(0, MAX_TASKS_PER_COMPANY)
        .map((t) => ({ id: t.id.slice(0, MAX_TASK_ID), text: t.text.slice(0, MAX_TASK_TEXT), done: t.done === true }));
    }
  }
  return out;
}

// Viewer paths are root-prefixed: `output/<…>` or `interview-prep/<file>.md`.

/** Does this file belong to the company `slug`? A folder `output/<slug>/…`, or a
 *  file whose name carries the slug as a whole token (`cv-…-acme-….pdf`,
 *  `interview-prep/acme-backend-engineer.md`), so "meta" never matches "metabase". */
export function matchesCompany(path, slug) {
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return false; // slugs are lowercase tokens joined by "-"
  const parts = path.split("/");
  if (parts[0] === "output" && parts.length > 2) return parts[1] === slug;
  const name = parts[parts.length - 1].toLowerCase();
  return new RegExp(`(^|[^a-z0-9])${slug}([^a-z0-9]|$)`).test(name);
}

/** The most useful file for a company: its interview prep, then its evaluation, then any. */
export function pickForCompany(paths, slug) {
  const mine = paths.filter((p) => matchesCompany(p, slug));
  const base = (p) => p.split("/").pop();
  return (
    mine.find((p) => base(p) === "interview-prep.md") ??
    mine.find((p) => p.startsWith("interview-prep/")) ??
    mine.find((p) => base(p) === "evaluation.md") ??
    mine[0] ??
    null
  );
}

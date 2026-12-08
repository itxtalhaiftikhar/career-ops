import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import { atomicWrite } from "@/lib/core/safe-write";
import { readJsonObject } from "@/lib/json-body";
import {
  hasOversizedTask,
  MAX_TASK_TEXT,
  normalizeProgress,
  PROGRESS_EDIT_BYTES,
  progressBytes,
  progressStateLimit,
} from "@/lib/prep.mjs";
import { readJsonFile } from "@/lib/json-file.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Prep checklist progress lives in the user's data folder, separate from the
// generated prep guides (those are never rewritten by ticking a box).
const file = () => path.join(careerOpsRoot(), "data", "prep-progress.json");

// Missing file -> empty progress. A damaged file is reported, not replaced:
// the viewer stops saving until the user fixes it, so no progress is lost.
export async function GET() {
  try {
    return Response.json(normalizeProgress(readJsonFile(file(), { ticks: {}, tasks: {} })));
  } catch {
    return Response.json(
      { error: "data/prep-progress.json could not be read. Fix or delete it, then reload." },
      { status: 500 },
    );
  }
}

// The viewer sends the whole progress object on every edit, so the body grows
// with it. A saved state may weigh up to 8 MiB (measured as the compact JSON
// the viewer sends), or as much as the file already on disk when progress
// saved before this limit is bigger; the body cap adds room for one edit on
// top. Whatever the GET returns therefore fits the next PUT, and the body is
// still counted as it arrives. Over the limit, the save is refused rather than
// trimmed, so nothing is silently dropped.
// The existing state's size, measured the same way as the new one (compact
// JSON of the normalized state), so the file's pretty-printing never adds
// allowance from one save to the next.
const savedBytes = (p: string) => {
  try {
    if (!fs.existsSync(p)) return 0;
    return progressBytes(normalizeProgress(readJsonFile(p, { ticks: {}, tasks: {} })));
  } catch {
    return 0;
  }
};

export async function PUT(req: Request) {
  const limit = progressStateLimit(savedBytes(file()));
  const body = await readJsonObject(req, { maxBytes: limit + PROGRESS_EDIT_BYTES });
  if (!body) return Response.json({ error: "Expected a JSON object." }, { status: 400 });
  if (hasOversizedTask(body)) {
    return Response.json({ error: `A task is longer than ${MAX_TASK_TEXT} characters. Shorten it.` }, { status: 400 });
  }
  const state = normalizeProgress(body);
  if (progressBytes(state) > limit) {
    return Response.json({ error: "Your prep progress is over 8 MiB. Remove some tasks, then try again." }, { status: 413 });
  }
  try {
    atomicWrite(file(), JSON.stringify(state, null, 2));
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not write data/prep-progress.json." }, { status: 500 });
  }
}

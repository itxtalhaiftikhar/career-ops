import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import { atomicWrite } from "@/lib/core/safe-write";
import { readJsonObject } from "@/lib/json-body";
import { hasOversizedTask, MAX_TASK_TEXT, normalizeProgress, PROGRESS_MAX_BYTES } from "@/lib/prep.mjs";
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
// with it. The cap is the largest state normalizeProgress keeps (prep.mjs,
// about 43 MB), not the 1 MiB default, which would refuse a state the GET
// above returns. It stays a fixed bound: the body is still counted as it arrives.

export async function PUT(req: Request) {
  const body = await readJsonObject(req, { maxBytes: PROGRESS_MAX_BYTES });
  if (!body) return Response.json({ error: "Expected a JSON object." }, { status: 400 });
  if (hasOversizedTask(body)) {
    return Response.json({ error: `A task is longer than ${MAX_TASK_TEXT} characters. Shorten it.` }, { status: 400 });
  }
  try {
    atomicWrite(file(), JSON.stringify(normalizeProgress(body), null, 2));
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not write data/prep-progress.json." }, { status: 500 });
  }
}

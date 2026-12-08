// /api/prep-progress receives the whole progress object on every edit, so its
// body cap is the largest state normalizeProgress keeps (PROGRESS_MAX_BYTES in
// prep.mjs) rather than the 1 MiB default: any state the GET returns saves
// again, and a body past the cap is refused without a write.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import "../helpers/web-ts-alias-loader.mjs";

const { PUT } = await import("../../src/app/api/prep-progress/route.ts");
const { MAX_COMPANIES, MAX_TICKS, PROGRESS_MAX_BYTES } = await import("../../src/lib/prep.mjs");

function useRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "co-prep-cap-"));
  const previous = process.env.CAREER_OPS_ROOT;
  process.env.CAREER_OPS_ROOT = root;
  t.after(() => {
    if (previous === undefined) delete process.env.CAREER_OPS_ROOT;
    else process.env.CAREER_OPS_ROOT = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

const put = (body) => PUT(new Request("http://fixture.invalid/api/prep-progress", {
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: typeof body === "string" ? body : JSON.stringify(body),
}));
const fullLists = (companies) => {
  const tasks = {};
  for (let c = 0; c < companies; c++) {
    tasks[`fictional-co-${c}`] = Array.from({ length: 200 }, (_, i) => ({ id: `t${c}-${i}`.padEnd(40, "0"), text: "Practice the system design round.".padEnd(300, "."), done: false }));
  }
  return { ticks: {}, tasks };
};

test("twenty full task lists save although the body is over 1 MiB", async t => {
  const root = useRoot(t);
  const body = JSON.stringify(fullLists(20));
  assert.ok(Buffer.byteLength(body) > 1024 * 1024);
  const res = await put(body);
  assert.equal(res.status, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(root, "data", "prep-progress.json"), "utf8"));
  assert.equal(Object.keys(saved.tasks).length, 20);
});

test("the largest state the route keeps fits under the cap", () => {
  const oneList = Buffer.byteLength(JSON.stringify(fullLists(1).tasks["fictional-co-0"]));
  const ticks = Buffer.byteLength(JSON.stringify(Object.fromEntries(
    Array.from({ length: MAX_TICKS }, (_, i) => [`interview-prep/fictional-co-${i}.md::${"x".repeat(120)}`, true]))));
  assert.ok(MAX_COMPANIES * (oneList + 64) + ticks < PROGRESS_MAX_BYTES);
});

test("thirty full task lists save too", async t => {
  useRoot(t);
  const body = JSON.stringify(fullLists(30));
  assert.ok(Buffer.byteLength(body) > 2 * 1024 * 1024);
  assert.equal((await put(body)).status, 200);
});

test("a body over the cap is refused without writing", async t => {
  const root = useRoot(t);
  const body = `{"ticks":{},"tasks":{},"pad":"${"x".repeat(PROGRESS_MAX_BYTES)}"}`;
  const res = await put(body);
  assert.equal(res.status, 400);
  assert.equal(fs.existsSync(path.join(root, "data", "prep-progress.json")), false);
});

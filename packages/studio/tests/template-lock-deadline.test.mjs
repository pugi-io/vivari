// The template lock's one deadline in kernel-worker.ts covers the bodies too: a server that
// sends headers and then goes silent ends the wait. The worker cannot be imported, so the
// functions are cut out of its source and evaluated with a stub platform.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const WORKER_SRC = new URL("../../core/src/workers/kernel-worker.ts", import.meta.url);

function cut(source, name) {
  const start = source.search(new RegExp(`(async )?function ${name}\\(`));
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, `${name} not found in kernel-worker.ts`);
  return source.slice(start, end + 3);
}

// An answer whose body never ends on its own, only when the request's signal says so.
const silent = (signal) => {
  const body = () => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  return { ok: true, status: 200, json: body, text: body };
};

async function lockWith(fetch) {
  const source = readFileSync(WORKER_SRC, "utf8").replace(/\r\n/g, "\n");
  const reports = [];
  const lines = [];
  const ctx = {
    AbortSignal,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch,
    TEMPLATE_LOCK_MANIFEST: "vendor/locks/index.json",
    TEMPLATE_LOCK_BUDGET_MS: 100,
    vendorUrl: (name) => "/" + name,
    reportAbsentManifest: (report) => reports.push(report),
    discardBody: () => {},
    post: (_type, { line }) => lines.push(line),
    errMsg: (err) => err.message,
  };
  vm.createContext(ctx);
  const functions = ["loadTemplateLockManifest", "fetchByDeadline", "fetchTemplateLock"].map((name) => cut(source, name));
  vm.runInContext("var templateLockManifest, templateLockManifestPromise = null;\n" + stripTypeScriptTypes(functions.join("\n")), ctx);
  // The deadline's own timer does not keep Node running.
  const alive = setTimeout(() => {}, 5_000);
  try {
    return { lock: await ctx.fetchTemplateLock("react"), reports, lines };
  } finally {
    clearTimeout(alive);
  }
}

test("a manifest body that goes silent ends at the deadline and is reported as not fetched", { timeout: 3_000 }, async () => {
  const { lock, reports } = await lockWith(async (_url, { signal }) => silent(signal));
  assert.equal(lock, null);
  assert.deepEqual(reports.map((report) => report.status), [0]);
});

test("a lockfile body that goes silent ends at the same deadline", { timeout: 3_000 }, async () => {
  const { lock, lines } = await lockWith(async (url, { signal }) =>
    url.endsWith("index.json") ? { ok: true, status: 200, json: async () => ({ react: { asset: "vendor/locks/react.json" } }) } : silent(signal),
  );
  assert.equal(lock, null);
  assert.equal(lines.length, 1);
});

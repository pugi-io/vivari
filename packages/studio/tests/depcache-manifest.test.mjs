// The depcache manifest load in kernel-worker.ts: a body cut by the time limit is a failed
// fetch, not a build assembled without the file. The worker cannot be imported, so the one
// function is cut out of its source and evaluated with a stub platform.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const WORKER_SRC = new URL("../../core/src/workers/kernel-worker.ts", import.meta.url);

function loadWith(json) {
  // A checkout with CRLF line endings must cut the function at the same place.
  const source = readFileSync(WORKER_SRC, "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("function loadDepCacheManifest()");
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "loadDepCacheManifest not found in kernel-worker.ts");
  const limit = new AbortController();
  const reports = [];
  const ctx = {
    AbortSignal: { timeout: () => limit.signal },
    DEPCACHE_MANIFEST: "vendor/depcache/index.json",
    MANIFEST_TIMEOUT_MS: 10_000,
    vendorUrl: (name) => "/" + name,
    reportAbsentManifest: (report) => reports.push(report),
    fetch: async () => ({ ok: true, status: 200, json: () => json(limit) }),
  };
  vm.createContext(ctx);
  vm.runInContext("var depCacheManifest, depCacheManifestPromise = null;\n" + stripTypeScriptTypes(source.slice(start, end + 3)), ctx);
  return { load: () => ctx.loadDepCacheManifest(), reports };
}

for (const name of ["AbortError", "TimeoutError"]) {
  test(`a body cut by the time limit (${name}) is reported as not fetched`, async () => {
    const { load, reports } = loadWith(async (limit) => {
      limit.abort();
      throw new DOMException("cut", name);
    });
    assert.equal(await load(), null);
    assert.deepEqual(reports.map((report) => report.status), [0]);
  });
}

test("a body that is not JSON, inside the limit, keeps its HTTP status", async () => {
  const { load, reports } = loadWith(async () => {
    throw new SyntaxError("Unexpected token <");
  });
  assert.equal(await load(), null);
  assert.deepEqual(reports.map((report) => report.status), [200]);
});

import { strict as assert } from "node:assert";
import { afterEach, test } from "node:test";
import { discardBody, fetchWithStallLimit } from "../../kernel-host/stall-fetch.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const LIMITS = { headersMs: 200, idleMs: 200 };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const aborted = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));

// A server that sends `pieces` pieces 40 ms apart, then ends or stays silent.
function serve(pieces, { stall = false } = {}) {
  globalThis.fetch = async (_url, { signal }) => {
    let sent = 0;
    const body = new ReadableStream({
      async pull(out) {
        if (sent === pieces) {
          if (!stall) return out.close();
          return aborted(signal);
        }
        await wait(40);
        sent++;
        out.enqueue(new TextEncoder().encode("x"));
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "application/wasm" } });
  };
}

test("a slow body that keeps coming is read in full, past any single limit", async () => {
  serve(8);
  const res = await fetchWithStallLimit("/a", LIMITS);
  assert.equal(res.ok, true);
  assert.equal(res.headers.get("content-type"), "application/wasm");
  assert.equal(await res.text(), "xxxxxxxx");
});

test("a body that goes silent rejects with a TimeoutError", async () => {
  serve(2, { stall: true });
  const res = await fetchWithStallLimit("/a", LIMITS);
  await assert.rejects(res.arrayBuffer(), { name: "TimeoutError" });
});

test("a server that never answers rejects with a TimeoutError", async () => {
  globalThis.fetch = (_url, { signal }) => aborted(signal);
  await assert.rejects(fetchWithStallLimit("/a", LIMITS), { name: "TimeoutError" });
});

test("another failure stays as it is", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(fetchWithStallLimit("/a", LIMITS), { name: "TypeError" });
});

test("the caller's own signal still cancels, before and after the answer", async () => {
  globalThis.fetch = (_url, { signal }) => (signal.aborted ? Promise.reject(signal.reason) : aborted(signal));
  const early = new AbortController();
  early.abort();
  await assert.rejects(fetchWithStallLimit("/a", LIMITS, { signal: early.signal }), { name: "AbortError" });
  serve(2, { stall: true });
  const late = new AbortController();
  const res = await fetchWithStallLimit("/a", { headersMs: 5000, idleMs: 5000 }, { signal: late.signal });
  setTimeout(() => late.abort(), 150);
  await assert.rejects(res.arrayBuffer(), { name: "AbortError" });
});

test("discarding an error answer's body cancels the download behind it", async () => {
  let cancelled = false;
  globalThis.fetch = async () =>
    new Response(new ReadableStream({ cancel: () => void (cancelled = true) }), { status: 503 });
  const res = await fetchWithStallLimit("/a", LIMITS);
  assert.equal(res.ok, false);
  discardBody(res);
  await wait(10);
  assert.equal(cancelled, true);
});

test("discarding is safe for an answer with no body, and for one whose download already failed", async () => {
  discardBody(new Response(null, { status: 404 }));
  serve(0, { stall: true });
  const caller = new AbortController();
  const res = await fetchWithStallLimit("/a", { headersMs: 5000, idleMs: 5000 }, { signal: caller.signal });
  caller.abort();
  await wait(10);
  discardBody(res);
  await wait(10);
});

// The precache of public/sw.js: a silent file is given up, a slow one is kept.
// The file is a classic script, so it is evaluated here with a stub platform.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const SW_SRC = new URL("../public/sw.js", import.meta.url);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("a file that goes silent is a miss; one that keeps coming is stored whole", async () => {
  const stored = new Map();
  const fetch = async (url, { signal }) => {
    let sent = 0;
    const body = new ReadableStream({
      async pull(out) {
        if (url === "/stuck.js" && sent === 1) {
          return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
        }
        if (sent === 8) return out.close();
        await wait(30);
        sent++;
        out.enqueue(new TextEncoder().encode("x"));
      },
    });
    return new Response(body, { status: 200 });
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, debug() {}, info() {} },
    URL, Response, Request, Headers, ReadableStream, TransformStream, AbortController, DOMException,
    MessageChannel, TextEncoder, TextDecoder, clearTimeout, atob, btoa, fetch,
    // Two hundred times faster: the 30 s limit fires after 150 ms.
    setTimeout: (fn, ms) => setTimeout(fn, ms / 200),
    caches: {
      open: async () => ({ match: async () => undefined, put: async (url, res) => void stored.set(url, await res.text()) }),
    },
    __VV_PRECACHE__: { id: "test", assets: ["/slow.js", "/stuck.js"], prefixes: [], shell: "" },
  };
  ctx.self = { location: new URL("http://localhost:5173/sw.js"), addEventListener() {} };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(SW_SRC, "utf8"), ctx);
  await ctx.precache();
  assert.deepEqual([...stored], [["/slow.js", "xxxxxxxx"]]);
});

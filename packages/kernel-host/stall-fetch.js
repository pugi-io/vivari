// A fetch that gives up on silence, not on size: `headersMs` until the server
// answers, then `idleMs` for each piece of the body. No limit on the whole, so a
// slow download that keeps moving goes on. Expiry rejects with a `TimeoutError`.
//
// Browser code: no AbortSignal.any (Safari before 17.4). The answer is a new
// Response over the watched body (no `url`); a caller's `init.signal` still cancels.

const STALL_MESSAGE = "The server stopped answering. Check your connection and try again.";

export async function fetchWithStallLimit(url, { headersMs, idleMs }, init = {}) {
  const controller = new AbortController();
  const caller = init.signal;
  const cancel = () => controller.abort(caller.reason);
  if (caller?.aborted) cancel();
  else caller?.addEventListener("abort", cancel, { once: true });
  const release = () => caller?.removeEventListener("abort", cancel);
  // The timer runs only while the network is awaited, never while the caller is
  // busy with what already arrived.
  const within = async (ms, step) => {
    const timer = setTimeout(() => controller.abort(new DOMException(STALL_MESSAGE, "TimeoutError")), ms);
    try {
      return await step;
    } catch (error) {
      throw controller.signal.aborted ? controller.signal.reason : error;
    } finally {
      clearTimeout(timer);
    }
  };
  const res = await within(headersMs, fetch(url, { ...init, signal: controller.signal })).catch((error) => {
    release();
    throw error;
  });
  if (!res.body) {
    release();
    return res;
  }
  const reader = res.body.getReader();
  const body = new ReadableStream({
    async pull(out) {
      const { done, value } = await within(idleMs, reader.read()).catch((error) => {
        release();
        throw error;
      });
      if (!done) return out.enqueue(value);
      release();
      out.close();
    },
    cancel: (reason) => {
      release();
      return reader.cancel(reason);
    },
  });
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

// For a caller that gives up on an answer (an error status): drops the body it
// will not read, and with it the download behind it.
export function discardBody(res) {
  res.body?.cancel().catch(() => {});
}

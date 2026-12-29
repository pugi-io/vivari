// Type declarations for stall-fetch.js. Keep in sync with its exports.

export interface StallLimits {
  headersMs: number;
  idleMs: number;
}

/**
 * `fetch` with limits on silence only. An answer with a body comes back as a new
 * `Response` over it: status, status text and headers are the server's, but `url`
 * is `""`, `redirected` is `false` and `type` is `"default"`.
 */
export function fetchWithStallLimit(url: string, limits: StallLimits, init?: RequestInit): Promise<Response>;

/** Drop the body of an answer that will not be read (an error status). */
export function discardBody(res: Response): void;

// Type declarations for stall-fetch.js. Keep in sync with its exports.

export interface StallLimits {
  headersMs: number;
  idleMs: number;
}

export function fetchWithStallLimit(url: string, limits: StallLimits, init?: RequestInit): Promise<Response>;

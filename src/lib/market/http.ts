import "server-only";
import { DAY, MINUTE, reserve } from "../rate-window";
import type { MarketProvider, SourceId } from "./types";

export type FailureKind = "budget" | "paused" | "network" | "http" | "shape";

export class ProviderError extends Error {
  constructor(
    readonly provider: SourceId,
    readonly kind: FailureKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

interface Health {
  failures: number;
  pausedUntil: number;
  lastError: string | null;
  lastSuccess: number | null;
}

const globalForHealth = globalThis as unknown as { vernierHealth?: Map<SourceId, Health> };
const health = (globalForHealth.vernierHealth ??= new Map<SourceId, Health>());

export function healthOf(id: SourceId): Health {
  let h = health.get(id);
  if (!h) health.set(id, (h = { failures: 0, pausedUntil: 0, lastError: null, lastSuccess: null }));
  return h;
}

function fail(id: SourceId, kind: FailureKind, message: string, pauseMs: number, status?: number): ProviderError {
  const h = healthOf(id);
  h.failures += 1;
  h.lastError = message;
  if (pauseMs) h.pausedUntil = Date.now() + pauseMs;
  return new ProviderError(id, kind, message, status);
}

/**
 * The only way out to a market data API. Every call is counted against the provider's
 * budget first, and a provider that keeps failing is left alone for a while.
 */
export async function callProvider(
  provider: Pick<MarketProvider, "id" | "label" | "limits">,
  url: string,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const { id, label, limits } = provider;
  const h = healthOf(id);
  if (h.pausedUntil > Date.now()) {
    throw new ProviderError(id, "paused", h.lastError ?? `${label} is paused after repeated errors.`);
  }
  if (!(await reserve(`calls:${id}:minute`, MINUTE, limits.perMinute))) {
    throw new ProviderError(id, "budget", `${label}: this minute's request budget is spent.`);
  }
  if (!(await reserve(`calls:${id}:day`, DAY, limits.perDay))) {
    throw new ProviderError(id, "budget", `${label}: today's request budget is spent.`);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "VernierTerminal/1.0", ...headers },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    // Back off longer each time: 15 s, 30 s, 60 s, up to 5 minutes.
    throw fail(id, "network", `${label} could not be reached.`, Math.min(300_000, 15_000 * 2 ** h.failures));
  }
  if (res.status === 404) throw new ProviderError(id, "http", `${label} has no data for this request.`, 404);
  if (res.status === 429) {
    const wait = Number(res.headers.get("retry-after")) * 1000;
    throw fail(id, "http", `${label} asked us to slow down.`, wait > 0 ? Math.min(wait, 900_000) : MINUTE, 429);
  }
  if (res.status === 401 || res.status === 403) {
    throw fail(id, "http", `${label} rejected the request (${res.status}). Check its key and plan.`, 5 * MINUTE, res.status);
  }
  if (!res.ok) throw fail(id, "http", `${label} answered with an error (${res.status}).`, h.failures > 1 ? MINUTE : 0, res.status);

  try {
    const body: unknown = await res.json();
    h.failures = 0;
    h.lastError = null;
    h.lastSuccess = Date.now();
    return body;
  } catch {
    throw fail(id, "shape", `${label} sent something that is not JSON.`, 0);
  }
}

/** Runs tasks a few at a time, keeping whatever succeeds. Rethrows only if nothing did. */
export async function settle<T, R>(items: T[], width: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let firstError: unknown;
  for (let i = 0; i < items.length; i += width) {
    const results = await Promise.allSettled(items.slice(i, i + width).map(task));
    for (const r of results) {
      if (r.status === "fulfilled") out.push(r.value);
      else firstError ??= r.reason;
    }
    // A spent budget or a pause will not clear within this loop.
    if (firstError instanceof ProviderError && firstError.kind !== "http") break;
  }
  if (!out.length && firstError) throw firstError;
  return out;
}

/** News links come from outside; only ever link to ordinary web pages. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

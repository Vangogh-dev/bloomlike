import "server-only";
import { db } from "./db";

export const MINUTE = 60_000;
export const DAY = 86_400_000;

const windowStart = (size: number) => new Date(Math.floor(Date.now() / size) * size);

/**
 * Takes `n` units from a fixed window if they fit, atomically, so the ceiling holds
 * across processes and serverless instances. Returns false when the window is full.
 */
export async function reserve(key: string, windowMs: number, limit: number, n = 1): Promise<boolean> {
  if (n > limit) return false;
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateWindow" ("key", "startsAt", "count")
    VALUES (${key}, ${windowStart(windowMs)}, ${n})
    ON CONFLICT ("key", "startsAt") DO UPDATE SET "count" = "RateWindow"."count" + ${n}
    WHERE "RateWindow"."count" + ${n} <= ${limit}
    RETURNING "count"`;
  return rows.length > 0;
}

/** Counts something without a ceiling. */
export async function tally(key: string, windowMs: number, n = 1): Promise<void> {
  if (n > 0) await reserve(key, windowMs, 2_000_000_000, n);
}

export async function readWindows(keys: string[], windowMs: number): Promise<Map<string, number>> {
  const rows = await db.rateWindow.findMany({ where: { key: { in: keys }, startsAt: windowStart(windowMs) } });
  return new Map(rows.map((r) => [r.key, r.count]));
}

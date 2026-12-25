import "server-only";
import { db } from "../db";
import { marketStatus } from "../market/clock";
import { belongs, firstAnswer, isLive, providersFor } from "../market/router";
import { computeTechnicals } from "../market/technicals";
import type { AssetClass, BarData, Interval, Ref } from "../market/types";
import { writeNotes } from "../market/wire";
import { DAY, tally } from "../rate-window";
import { singleFlight } from "../single-flight";
import { saveNews } from "./news-store";

const MINUTE = 60_000;
export const daysAgo = (n: number, now = new Date()) => new Date(now.getTime() - n * DAY);

const syncKey = (id: number, interval: Interval) => `bars:${id}:${interval}`;

function barsAreFresh(syncedAt: Date, source: string, cls: AssetClass, interval: Interval, now: Date): boolean {
  if (!belongs(source, cls)) return false;
  const age = now.getTime() - syncedAt.getTime();
  const lively = interval === "D1" ? (source === "sim" ? MINUTE : 10 * MINUTE) : source === "sim" ? 15_000 : MINUTE;
  if (cls === "FX") return age < 180 * MINUTE;
  if (cls === "CRYPTO") return age < lively;
  const { state, session } = marketStatus(now);
  if (state === "open") return age < lively;
  return syncedAt.getTime() >= session.close.getTime() + (source === "sim" ? 0 : 20 * MINUTE);
}

export async function insertBars(instrumentId: number, interval: Interval, bars: BarData[], source: string): Promise<void> {
  for (let i = 0; i < bars.length; i += 4000) {
    const page = JSON.stringify(bars.slice(i, i + 4000).map((b) => [b.ts, b.open, b.high, b.low, b.close, b.volume]));
    await db.$executeRaw`
      INSERT INTO "Bar" ("instrumentId","interval","ts","open","high","low","close","volume","source")
      SELECT ${instrumentId}, ${interval}::"Interval", (r->>0)::timestamp, (r->>1)::float8, (r->>2)::float8, (r->>3)::float8, (r->>4)::float8, (r->>5)::float8, ${source}
      FROM jsonb_array_elements(${page}::jsonb) AS r
      ON CONFLICT ("instrumentId","interval","ts") DO UPDATE SET
        "open"=EXCLUDED."open", "high"=EXCLUDED."high", "low"=EXCLUDED."low", "close"=EXCLUDED."close", "volume"=EXCLUDED."volume", "source"=EXCLUDED."source"`;
  }
}

/** Works out returns, averages and sparkline from daily bars and stores them for the screener. */
export async function saveTechnicals(instrumentId: number, bars: BarData[], source: string): Promise<void> {
  if (bars.length < 2) return;
  const data = { ...computeTechnicals(bars), techSource: source, techAt: new Date() };
  await db.metric.upsert({ where: { instrumentId }, create: { instrumentId, ...data }, update: data });
}

export async function readBars(instrumentId: number, interval: Interval, from: Date): Promise<(BarData & { source: string })[]> {
  return db.bar.findMany({
    where: { instrumentId, interval, ts: { gte: from } },
    orderBy: { ts: "asc" },
    select: { ts: true, open: true, high: true, low: true, close: true, volume: true, source: true },
  });
}

/**
 * Makes sure stored bars reach back to `from` and are current, asking the provider only
 * for what is missing. Returns an error message when it had to settle for less.
 */
export async function ensureBars(refs: Ref[], interval: Interval, from: Date): Promise<string | null> {
  if (!refs.length) return null;
  const now = new Date();
  const states = new Map(
    (await db.syncState.findMany({ where: { key: { in: refs.map((r) => syncKey(r.id, interval)) } } })).map((s) => [s.key, s]),
  );
  let problem: string | null = null;

  for (const cls of new Set(refs.map((r) => r.assetClass))) {
    const group = refs.filter((r) => r.assetClass === cls);
    const providers = providersFor("bars", cls);
    if (!providers.length) {
      problem = isLive(cls) ? "No price history: the configured source only covers quotes. An Alpaca key adds charts." : null;
      continue;
    }
    /** Needs its whole history (new, wrong mode, or not far enough back). */
    const full: Ref[] = [];
    /** Only needs the last few bars. */
    const tail: Ref[] = [];
    for (const ref of group) {
      const s = states.get(syncKey(ref.id, interval));
      const covers = s?.coversFrom && s.coversFrom.getTime() <= from.getTime() + 4 * DAY;
      if (!s || !covers || !belongs(s.source, cls)) full.push(ref);
      else if (!barsAreFresh(s.syncedAt, s.source, cls, interval, now)) tail.push(ref);
    }
    if (isLive(cls) && group.length > full.length + tail.length) {
      void tally(`saved:${providers[0].id}:day`, DAY, 1).catch(() => {});
    }

    const run = async (batch: Ref[], start: Date, complete: boolean) => {
      if (!batch.length) return;
      await singleFlight(`bars:${interval}:${complete}:${batch.map((r) => r.id).join(",")}`, async () => {
        const answer = await firstAnswer(providers, (p) => p.bars?.(batch, interval, start));
        if (!answer.provider) {
          problem = answer.error?.message ?? "No price history available.";
          return;
        }
        const source = answer.provider.id;
        for (const ref of batch) {
          const bars = answer.value.get(ref.symbol) ?? [];
          const key = syncKey(ref.id, interval);
          const previous = states.get(key);
          if (previous && !belongs(previous.source, cls)) {
            await db.bar.deleteMany({ where: { instrumentId: ref.id, interval } });
          }
          await insertBars(ref.id, interval, bars, source);
          const coversFrom = complete ? start : previous?.coversFrom ?? start;
          const state = { source, syncedAt: now, coversFrom };
          await db.syncState.upsert({ where: { key }, create: { key, ...state }, update: state });
          if (interval === "D1") await digest(ref, source, batch.length === 1);
        }
      });
    };
    await run(full, from, true);
    await run(tail, interval === "D1" ? daysAgo(6, now) : daysAgo(cls === "CRYPTO" ? 1 : 4, now), false);
  }
  return problem;
}

/** After new daily bars: refresh the screener's numbers and write any market notes. */
async function digest(ref: Ref, source: string, detailed: boolean): Promise<void> {
  const now = new Date();
  const bars = await readBars(ref.id, "D1", daysAgo(420, now));
  await saveTechnicals(ref.id, bars, source);
  await saveNews(writeNotes(ref, bars, { source, since: daysAgo(detailed ? 45 : 12, now), now, detailed }), source);
}

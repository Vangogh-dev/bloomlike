import "server-only";
import { db } from "../db";
import { marketStatus } from "../market/clock";
import { belongs, firstAnswer, providersFor } from "../market/router";
import type { AssetClass, FundamentalData, Ref } from "../market/types";
import { singleFlight } from "../single-flight";
import { daysAgo, ensureBars, saveTechnicals } from "./bars";
import { toRef } from "./instruments";
import { fetchQuotes, quoteIsFresh } from "./quotes";

/**
 * Keeps the whole universe current for the board and the screener. Only sources that can
 * price everything in a few calls are used here; per-symbol sources would burn a day's
 * budget, so with those the universe is refreshed by `npm run refresh` instead.
 */

const MINUTE = 60_000;
const CLASSES: AssetClass[] = ["STOCK", "ETF", "CRYPTO", "FX"];
const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function allRefs(cls: AssetClass): Promise<Ref[]> {
  return (await db.instrument.findMany({ where: { assetClass: cls }, orderBy: { rank: "asc" } })).map(toRef);
}

export async function saveFundamentals(id: number, f: FundamentalData, source: string): Promise<void> {
  const data = { ...f, fundSource: source, fundAt: new Date() };
  await db.metric.upsert({ where: { instrumentId: id }, create: { instrumentId: id, ...data }, update: data });
}

export async function ensureFundamentals(ref: Ref, maxAgeMs = 24 * 60 * MINUTE): Promise<void> {
  const row = await db.metric.findUnique({ where: { instrumentId: ref.id }, select: { fundAt: true, fundSource: true } });
  if (row?.fundAt && row.fundSource && belongs(row.fundSource, ref.assetClass) && Date.now() - row.fundAt.getTime() < maxAgeMs) return;
  await singleFlight(`fund:${ref.id}`, async () => {
    const answer = await firstAnswer(providersFor("fundamentals", ref.assetClass), (p) => p.fundamentals?.(ref));
    if (answer.provider && answer.value) await saveFundamentals(ref.id, answer.value, answer.provider.id);
  });
}

function canSweep(cls: AssetClass): boolean {
  const provider = providersFor("quotes", cls)[0];
  return provider !== undefined && provider.id !== "finnhub";
}

export async function refreshUniverseQuotes(): Promise<void> {
  for (const cls of CLASSES) {
    if (!canSweep(cls)) continue;
    const refs = await allRefs(cls);
    const oldest = await db.quote.findFirst({
      where: { instrument: { assetClass: cls } }, orderBy: { fetchedAt: "asc" }, select: { fetchedAt: true, source: true },
    });
    const missing = await db.instrument.count({ where: { assetClass: cls, quote: null } });
    const now = new Date();
    if (oldest && !missing) {
      const sinceFetch = now.getTime() - oldest.fetchedAt.getTime();
      if (quoteIsFresh(oldest, cls, now)) continue;
      // During the session a sweep a minute is plenty; what is on screen polls faster.
      if (belongs(oldest.source, cls) && sinceFetch < MINUTE) continue;
    }
    for (const group of chunk(refs, 600)) await fetchQuotes(group);
  }
}

/** Recomputes returns and averages once per trading day. */
export async function refreshUniverseTechnicals(): Promise<void> {
  const now = new Date();
  const { session, state } = marketStatus(now);
  const settled = state === "open" ? session.open : session.close;
  for (const cls of CLASSES) {
    const provider = providersFor("bars", cls)[0];
    if (!provider?.bars) continue;
    const refs = await allRefs(cls);
    const metrics = new Map(
      (await db.metric.findMany({ where: { instrumentId: { in: refs.map((r) => r.id) } }, select: { instrumentId: true, techAt: true, techSource: true } }))
        .map((m) => [m.instrumentId, m]),
    );
    const cutoff = cls === "CRYPTO" || cls === "FX" ? now.getTime() - 6 * 60 * MINUTE : settled.getTime();
    const due = refs.filter((r) => {
      const m = metrics.get(r.id);
      return !m?.techAt || !m.techSource || !belongs(m.techSource, cls) || m.techAt.getTime() < cutoff;
    });
    if (provider.id !== "sim") {
      // Real history is worth keeping; ensureBars stores it and recomputes as it goes.
      for (const group of chunk(due, 50)) await ensureBars(group, "D1", daysAgo(420, now));
      continue;
    }
    for (const group of chunk(due, 40)) {
      const bars = await provider.bars(group, "D1", daysAgo(400, now));
      await Promise.all(group.map(async (ref) => {
        await saveTechnicals(ref.id, bars.get(ref.symbol) ?? [], "sim");
        const f = await provider.fundamentals?.(ref);
        if (f) await saveFundamentals(ref.id, f, "sim");
      }));
      // Let requests through between batches.
      await new Promise((r) => setImmediate(r));
    }
  }
}

export async function refreshUniverse(): Promise<void> {
  await singleFlight("universe", async () => {
    await refreshUniverseQuotes();
    await refreshUniverseTechnicals();
  });
}

/** True when stored prices are from an earlier session than the current one. */
export async function universeIsOutdated(): Promise<boolean> {
  const spy = await db.quote.findFirst({ where: { instrument: { symbol: "SPY" } } });
  if (!spy) return true;
  const { session } = marketStatus(new Date());
  return spy.asOf < session.open;
}

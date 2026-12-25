import "server-only";
import type { Instrument } from "@/generated/prisma/client";
import { db } from "../db";
import { demoOnly, firstAnswer, LIVE_PROVIDERS } from "../market/router";
import type { InstrumentData, Ref } from "../market/types";
import { rankOf } from "../market/universe";

export type { Instrument };

export const toRef = (i: Instrument): Ref => ({
  id: i.id, symbol: i.symbol, name: i.name, assetClass: i.assetClass, sector: i.sector, industry: i.industry, cik: i.cik,
});

/** Every stored symbol a typed token could mean, most likely first. */
export function candidates(raw: string): string[] {
  const t = raw.trim().toUpperCase().replace(/^\$/, "");
  if (!t) return [];
  const list = [t];
  if (t.includes("/")) list.push(t.replace("/", ""), t.replace("/", "."), t.replace("/", "-"));
  if (/^[A-Z]{1,4}-[A-Z]$/.test(t)) list.push(t.replace("-", "."));
  if (/^[A-Z0-9]{2,10}$/.test(t)) list.push(`${t}-USD`);
  if (/^[A-Z]{3}$/.test(t)) list.push(`${t}USD`, `USD${t}`);
  return [...new Set(list)];
}

/** An instrument we already hold, by symbol or by the start of its company name. */
export async function findStored(raw: string): Promise<Instrument | null> {
  const list = candidates(raw);
  if (!list.length || raw.length > 40) return null;
  const stored = await db.instrument.findMany({ where: { symbol: { in: list } } });
  for (const symbol of list) {
    const hit = stored.find((i) => i.symbol === symbol);
    if (hit) return hit;
  }
  if (raw.trim().length < 3) return null;
  return db.instrument.findFirst({
    where: { name: { startsWith: raw.trim(), mode: "insensitive" } },
    orderBy: [{ rank: "asc" }, { symbol: "asc" }],
  });
}

/** Turns what someone typed into an instrument, asking a provider (and saving the answer) if we do not hold it. */
export async function resolveInstrument(raw: string): Promise<Instrument | null> {
  return (await findStored(raw)) ?? (raw.length > 40 ? null : lookupInstrument(candidates(raw)));
}

async function lookupInstrument(symbols: string[]): Promise<Instrument | null> {
  if (demoOnly()) return null;
  const providers = LIVE_PROVIDERS.filter((p) => p.lookup && p.enabled());
  for (const symbol of symbols.filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s))) {
    const relevant = providers.filter((p) => (symbol.endsWith("-USD") ? p.id === "coinbase" : p.id === "finnhub"));
    const answer = await firstAnswer<InstrumentData | null>(relevant, (p) => p.lookup?.(symbol));
    if (answer.provider && answer.value) {
      const d = answer.value;
      return db.instrument.upsert({
        where: { symbol: d.symbol },
        update: {},
        create: { ...d, rank: rankOf(d.symbol, d.assetClass) + 1000 },
      });
    }
  }
  return null;
}

export async function searchInstruments(q: string, take = 8): Promise<Instrument[]> {
  const text = q.trim().replace(/^\$/, "");
  if (!text) return [];
  const exact = candidates(text);
  const rows = await db.instrument.findMany({
    where: {
      OR: [
        { symbol: { in: exact } },
        { symbol: { startsWith: text.toUpperCase().replace("/", "") } },
        ...(text.length >= 2 ? [{ name: { contains: text, mode: "insensitive" as const } }] : []),
      ],
    },
    orderBy: [{ rank: "asc" }, { symbol: "asc" }],
    take: 60,
  });
  const lower = text.toLowerCase();
  const score = (i: Instrument) => {
    const e = exact.indexOf(i.symbol);
    if (e >= 0) return e;
    if (i.symbol.startsWith(text.toUpperCase())) return 10;
    if (i.name.toLowerCase().startsWith(lower)) return 11;
    if (i.name.toLowerCase().includes(` ${lower}`)) return 12;
    return 13;
  };
  return rows.sort((a, b) => score(a) - score(b) || a.rank - b.rank).slice(0, take);
}

/** Preserves the order of `symbols` and drops unknown ones. */
export async function instrumentsBySymbol(symbols: string[]): Promise<Instrument[]> {
  const rows = await db.instrument.findMany({ where: { symbol: { in: symbols } } });
  return symbols.flatMap((s) => rows.find((r) => r.symbol === s) ?? []);
}

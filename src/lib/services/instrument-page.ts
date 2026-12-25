import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "../db";
import { resolveInstrument, toRef } from "./instruments";
import { getQuotes } from "./quotes";
import { activeList } from "./watchlists";

/** What every instrument screen starts from. */
export const loadInstrument = cache(async (rawSymbol: string, userId: string) => {
  const instrument = await resolveInstrument(decodeURIComponent(rawSymbol));
  if (!instrument) notFound();
  const [quotes, lists, open] = await Promise.all([
    getQuotes([toRef(instrument)]),
    db.watchlist.findMany({ where: { userId, items: { some: { instrumentId: instrument.id } } }, select: { id: true, name: true }, orderBy: { position: "asc" } }),
    activeList(userId),
  ]);
  return { instrument, quote: quotes.get(instrument.symbol) ?? null, watching: { lists: lists.map((l) => l.name), open: open.name, inOpen: lists.some((l) => l.id === open.id) } };
});

import { notFound } from "next/navigation";
import { after } from "next/server";
import { WatchTable, type WatchRow } from "@/components/watch-table";
import { db } from "@/lib/db";
import { daysAgo, ensureBars } from "@/lib/services/bars";
import { toRef } from "@/lib/services/instruments";
import { getQuotes } from "@/lib/services/quotes";
import { activeList, itemsOf, listsOf } from "@/lib/services/watchlists";
import { requireUser } from "@/lib/session";

/** Shows one list, or the open one when no id is given. */
export async function WatchScreen({ params }: { params?: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = params ? (await params).id : (await activeList(user.id)).id;
  const lists = await listsOf(user.id);
  const list = lists.find((l) => l.id === id);
  if (!list) notFound();
  if (user.activeWatchlistId !== id) await db.user.update({ where: { id: user.id }, data: { activeWatchlistId: id } });

  const instruments = await itemsOf(id);
  const refs = instruments.map(toRef);
  const quotes = await getQuotes(refs);
  // Trend lines and returns come from daily bars; fetch any that are missing for next time.
  after(() => ensureBars(refs, "D1", daysAgo(400)));

  const rows: WatchRow[] = instruments.map((i) => ({
    symbol: i.symbol, name: i.name, assetClass: i.assetClass, quote: quotes.get(i.symbol) ?? null,
    spark: i.metric?.spark ?? [], month: i.metric?.return1m ?? null, ytd: i.metric?.returnYtd ?? null,
    range: i.metric?.rangePct ?? null, cap: i.metric?.marketCap ?? null,
  }));
  return <WatchTable key={`${id}:${rows.map((r) => r.symbol)}`} listId={id} listName={list.name} lists={lists.map((l) => ({ id: l.id, name: l.name, count: l._count.items }))} rows={rows} />;
}

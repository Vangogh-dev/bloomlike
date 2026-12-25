"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { setActiveListAction } from "@/app/(desk)/actions";
import { claimKeys } from "@/lib/client/desk-bus";
import { displaySymbol } from "@/lib/format";
import type { AssetClass } from "@/lib/market/types";
import type { QuoteView } from "@/lib/services/quotes";
import { LivePct, LivePrice } from "./live";

export interface RailList {
  id: string;
  name: string;
  items: { symbol: string; assetClass: AssetClass; name: string }[];
}

/** The open watchlist, always at hand beside the main screen. */
export function Rail({ lists, activeId, quotes }: { lists: RailList[]; activeId: string | null; quotes: Record<string, QuoteView> }) {
  const [picked, setPicked] = useState<{ id: string; from: string | null } | null>(null);
  const [, startTransition] = useTransition();
  // A choice made here holds until the server says another list was opened.
  const id = picked && picked.from === activeId ? picked.id : activeId;
  const at = Math.max(0, lists.findIndex((l) => l.id === id));
  const list = lists[at];

  useEffect(() => {
    const select = (step: number) => {
      const next = lists[(at + step + lists.length) % lists.length];
      if (!next) return;
      setPicked({ id: next.id, from: activeId });
      startTransition(() => setActiveListAction(next.id));
    };
    return claimKeys((e) => {
      if ((e.key !== "[" && e.key !== "]") || location.pathname.startsWith("/watch")) return false;
      select(e.key === "]" ? 1 : -1);
      return true;
    });
  }, [lists, at, activeId]);

  if (!list) return null;
  return (
    <section className="panel" aria-label="Watchlist">
      <div className="panel-head">
        <label className="flex min-w-0 items-baseline gap-2">
          <span className="sr-only">Watchlist</span>
          <select
            value={list.id}
            onChange={(e) => {
              const next = e.target.value;
              setPicked({ id: next, from: activeId });
              startTransition(() => setActiveListAction(next));
            }}
            className="-ml-1 max-w-44 truncate bg-transparent font-[650]"
          >
            {lists.map((l) => <option key={l.id} value={l.id} className="bg-plate">{l.name}</option>)}
          </select>
        </label>
        <Link href={`/watch/${list.id}`} className="text-xs text-quiet hover:text-ink">Open list</Link>
      </div>
      {list.items.length ? (
        <ul data-list className="max-h-[52vh] overflow-y-auto">
          {list.items.map((i) => (
            <li key={i.symbol} className="row flex items-baseline gap-2 border-b border-rule/50 px-3 py-1.5 last:border-0" data-symbol={i.symbol}>
              <Link data-nav href={`/i/${encodeURIComponent(i.symbol)}`} title={i.name} className="min-w-0 flex-1 truncate font-semibold after:absolute after:inset-0">
                {displaySymbol(i.symbol, i.assetClass)}
              </Link>
              <LivePrice symbol={i.symbol} initial={quotes[i.symbol] ?? null} />
              <LivePct symbol={i.symbol} initial={quotes[i.symbol] ?? null} className="w-16 text-right" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 py-4 text-quiet">Nothing here yet. Open a ticker and press <kbd className="key font-sans">+</kbd>.</p>
      )}
    </section>
  );
}

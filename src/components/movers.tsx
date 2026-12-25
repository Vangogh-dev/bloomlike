"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useQuotes } from "@/lib/client/quote-store";
import { displaySymbol } from "@/lib/format";
import type { AssetClass } from "@/lib/market/types";
import type { QuoteView } from "@/lib/services/quotes";
import { LivePct, LivePrice } from "./live";

export interface MoverRow {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  quote: QuoteView;
  /** Shown in place of the price when set. */
  value?: string;
}

/** A ranked list that keeps its order right as prices move. */
export function MoverList({ rows, sort }: { rows: MoverRow[]; sort: "up" | "down" | "none" }) {
  const live = useQuotes(useMemo(() => rows.map((r) => r.quote), [rows]));
  const change = new Map(live.map((q) => [q.symbol, q.changePct]));
  const ordered = sort === "none" ? rows : [...rows].sort((a, b) => (change.get(b.symbol)! - change.get(a.symbol)!) * (sort === "up" ? 1 : -1));
  return (
    <ul data-list className="py-1">
      {ordered.map((r) => (
        <li key={r.symbol} data-symbol={r.symbol} className="row flex items-baseline gap-2 px-3 py-[5px] max-md:py-2">
          <Link data-nav href={`/i/${encodeURIComponent(r.symbol)}`} className="w-14 shrink-0 font-semibold after:absolute after:inset-0">{displaySymbol(r.symbol, r.assetClass)}</Link>
          <span className="narrow min-w-0 flex-1 truncate text-quiet">{r.name}</span>
          {r.value ? <span className="num">{r.value}</span> : <LivePrice symbol={r.symbol} initial={r.quote} />}
          <LivePct symbol={r.symbol} initial={r.quote} className="w-16 text-right" />
        </li>
      ))}
      {!rows.length && <li className="px-3 py-3 text-quiet">None right now.</li>}
    </ul>
  );
}

/** Sector funds from strongest to weakest, as bars either side of zero. */
export function SectorList({ rows }: { rows: MoverRow[] }) {
  const live = useQuotes(useMemo(() => rows.map((r) => r.quote), [rows]));
  const change = new Map(live.map((q) => [q.symbol, q.changePct]));
  const widest = Math.max(0.5, ...live.map((q) => Math.abs(q.changePct)));
  const ordered = [...rows].sort((a, b) => change.get(b.symbol)! - change.get(a.symbol)!);
  return (
    <ul data-list className="py-1 md:max-xl:columns-2 md:max-xl:gap-3">
      {ordered.map((s) => {
        const v = change.get(s.symbol) ?? 0;
        const size = (Math.abs(v) / widest) * 48;
        return (
          <li key={s.symbol} data-symbol={s.symbol} className="row grid break-inside-avoid grid-cols-[minmax(0,1fr)_7rem_4rem] items-center gap-2 px-3 py-[5px] max-md:py-2">
            <Link data-nav href={`/i/${s.symbol}`} className="narrow truncate after:absolute after:inset-0">{s.name}</Link>
            <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-2.5 w-full" aria-hidden="true">
              <rect x={v >= 0 ? 50 : 50 - size} width={size} height="10" fill={v >= 0 ? "var(--up)" : "var(--down)"} />
              <line x1="50" x2="50" y1="0" y2="10" stroke="var(--rule-strong)" vectorEffect="non-scaling-stroke" />
            </svg>
            <LivePct symbol={s.symbol} initial={s.quote} className="text-right" />
          </li>
        );
      })}
    </ul>
  );
}

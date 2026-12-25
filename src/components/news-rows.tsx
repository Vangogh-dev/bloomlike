import Link from "next/link";
import { displaySymbol, fmtStamp } from "@/lib/format";
import type { NewsView } from "@/lib/services/news";
import { Sim } from "./bits";

/** Compact headlines for boards and side panels. The reader lives on the news screen. */
export function NewsRows({ items, empty = "No headlines yet.", own }: { items: NewsView[]; empty?: string; own?: string }) {
  const now = new Date();
  const mixed = items.some((n) => n.source !== "sim");
  if (!items.length) return <p className="px-3 py-4 text-quiet">{empty}</p>;
  return (
    <ul data-list>
      {items.map((n) => (
        <li key={n.id} className="row grid grid-cols-[6.2rem_minmax(0,1fr)] items-baseline gap-x-2 border-b border-rule/50 px-3 py-1.5 last:border-0 max-md:grid-cols-1 max-md:py-2.5">
          <span className="num text-xs text-quiet max-md:order-2">{fmtStamp(n.publishedAt, now)} <span className="md:hidden">· {n.publisher} {mixed && <Sim source={n.source} />}</span></span>
          <span className="flex min-w-0 items-baseline gap-2">
            <Link data-nav href={`/news?open=${n.id}`} className="min-w-0 after:absolute after:inset-0 md:truncate">{n.headline}</Link>
            <span className="ml-auto flex shrink-0 items-baseline gap-1.5 text-xs text-quiet max-md:hidden">
              {n.symbols.filter((s) => s.symbol !== own).slice(0, 2).map((s) => <span key={s.symbol} className="font-semibold">{displaySymbol(s.symbol, s.assetClass)}</span>)}
              {mixed && <Sim source={n.source} />}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

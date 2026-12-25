"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { displaySymbol, fmtDayEt, fmtTime } from "@/lib/format";
import type { NewsView } from "@/lib/services/news";
import { Sim } from "./bits";

/**
 * Headlines on the left, the story on the right. Moving through the list with the arrow
 * keys changes the story; on a phone it opens in place.
 */
export function NewsDesk({ items, openId, now, empty, own }: { items: NewsView[]; openId?: string; now: string; empty: React.ReactNode; /** Ticker this page is already about. */ own?: string }) {
  const [picked, setPicked] = useState<string | null>(openId ?? null);
  const open = items.find((i) => i.id === picked) ?? items[0];
  const days = useMemo(() => {
    const groups: { day: string; items: NewsView[] }[] = [];
    for (const n of items) {
      const day = fmtDayEt(n.publishedAt);
      if (groups[groups.length - 1]?.day === day) groups[groups.length - 1].items.push(n);
      else groups.push({ day, items: [n] });
    }
    return groups;
  }, [items]);

  const mixed = items.some((n) => n.source !== "sim");
  if (!items.length) return <div className="panel">{empty}</div>;
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="panel" data-list>
        {days.map((g) => (
          <section key={g.day}>
            <h2 className="border-b border-rule bg-bench/60 px-3 py-1 text-xs font-semibold">{g.day === fmtDayEt(now) ? `Today, ${g.day}` : g.day}</h2>
            <ul>
              {g.items.map((n) => (
                <li key={n.id} className="row border-b border-rule/50" data-current={open?.id === n.id && picked !== null} data-symbol={n.symbols[0]?.symbol}>
                  <button
                    type="button" data-nav aria-expanded={picked === n.id} onFocus={() => setPicked(n.id)} onClick={() => setPicked(n.id)}
                    onDoubleClick={() => n.url && window.open(n.url, "_blank", "noopener")}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && n.url) window.open(n.url, "_blank", "noopener");
                    }}
                    className="grid w-full grid-cols-[3rem_minmax(0,1fr)] items-baseline gap-x-2 px-3 py-1.5 text-left max-md:py-2.5"
                  >
                    <span className="num text-xs text-quiet">{fmtTime(n.publishedAt)}</span>
                    <span>
                      {n.headline}{" "}
                      <span className="text-xs text-quiet">{n.symbols.filter((s) => s.symbol !== own).slice(0, 3).map((s) => displaySymbol(s.symbol, s.assetClass)).join(" ")} {mixed && <Sim source={n.source} />}</span>
                    </span>
                  </button>
                  {picked === n.id && <div className="border-t border-rule/50 px-3 pb-3 pt-2 lg:hidden"><Story item={n} compact /></div>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {open && (
        <article className="panel sticky top-[6.4rem] hidden px-4 py-4 lg:block" aria-live="polite">
          <Story item={open} />
        </article>
      )}
    </div>
  );
}

function Story({ item: n, compact = false }: { item: NewsView; compact?: boolean }) {
  return (
    <>
      {!compact && <h2 className="text-lg font-semibold leading-snug">{n.headline}</h2>}
      <p className={`text-xs text-quiet ${compact ? "" : "mt-1.5"}`}>{n.publisher}, {fmtDayEt(n.publishedAt)} {fmtTime(n.publishedAt)} ET <Sim source={n.source} /></p>
      {n.summary && <p className="mt-2 max-w-prose text-base">{n.summary}</p>}
      {n.source === "sim" && <p className="mt-2 text-xs text-quiet">Written from simulated prices. Nothing here happened.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {n.url && <a href={n.url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">Read at {n.publisher}</a>}
        {n.symbols.map((s) => <Link key={s.symbol} href={`/i/${encodeURIComponent(s.symbol)}`} className="btn">{displaySymbol(s.symbol, s.assetClass)}</Link>)}
      </div>
    </>
  );
}

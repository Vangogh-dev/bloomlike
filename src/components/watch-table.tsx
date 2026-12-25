"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { claimKeys, runCommand } from "@/lib/client/desk-bus";
import { direction, displaySymbol, fmtCompact, fmtPct } from "@/lib/format";
import type { AssetClass } from "@/lib/market/types";
import type { QuoteView } from "@/lib/services/quotes";
import { Empty, Sim, Spark } from "./bits";
import { LiveChange, LivePct, LivePrice, LiveVolume } from "./live";

export interface WatchRow {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  quote: QuoteView | null;
  spark: number[];
  month: number | null;
  ytd: number | null;
  range: number | null;
  cap: number | null;
}

interface Props {
  listId: string;
  listName: string;
  lists: { id: string; name: string; count: number }[];
  rows: WatchRow[];
}

/** Quoted when it has spaces, so "to Paris and New York" is read as one name. */
const quoted = (name: string) => `"${name}"`;

export function WatchTable({ listId, listName, lists, rows }: Props) {
  const router = useRouter();
  // Next keeps recent screens mounted but hidden, so ids and lookups stay local to this one.
  const id = useId();
  const table = useRef<HTMLElement>(null);
  const [order, setOrder] = useState(rows);
  const [adding, setAdding] = useState("");
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const [name, setName] = useState("");
  // When everything is simulated the header already says so.
  const mixed = rows.some((r) => r.quote && r.quote.source !== "sim");

  useEffect(() => claimKeys((e) => {
    if (e.key === "[" || e.key === "]") {
      const at = lists.findIndex((l) => l.id === listId);
      const next = lists[(at + (e.key === "]" ? 1 : -1) + lists.length) % lists.length];
      if (next && next.id !== listId) router.push(`/watch/${next.id}`);
      return true;
    }
    if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const symbol = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("main [data-symbol]")?.dataset.symbol;
      const from = order.findIndex((r) => r.symbol === symbol);
      const to = from + (e.key === "ArrowUp" ? -1 : 1);
      if (from < 0 || to < 0 || to >= order.length) return true;
      const next = [...order];
      [next[from], next[to]] = [next[to], next[from]];
      setOrder(next);
      // The row keeps focus because React moves the same element.
      void fetch("/api/watch/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ listId, symbols: next.map((r) => r.symbol) }) });
      requestAnimationFrame(() => table.current?.querySelector<HTMLElement>(`[data-symbol="${CSS.escape(symbol!)}"] [data-nav]`)?.focus());
      return true;
    }
    return false;
  }), [listId, lists, order, router]);

  return (
    <div className="space-y-3 max-md:space-y-2">
      <section className="panel">
        <div className="flex flex-wrap items-center justify-between gap-x-4 px-2">
          <h1 className="sr-only">Watchlist: {listName}</h1>
          <nav aria-label="Watchlists" className="flex min-w-0 overflow-x-auto">
            {lists.map((l) => (
              <Link key={l.id} href={`/watch/${l.id}`} className="tab" aria-current={l.id === listId ? "page" : undefined}>{l.name} <span className="num text-xs text-quiet">{l.count}</span></Link>
            ))}
          </nav>
          <div className="flex">
            <button type="button" className="tab" onClick={() => { setName(""); setNaming("new"); }}>New list</button>
            <button type="button" className="tab" onClick={() => { setName(listName); setNaming("rename"); }}>Rename</button>
            {lists.length > 1 && <button type="button" className="tab" onClick={() => confirm(`Delete the list "${listName}"? The instruments stay in the universe.`) && runCommand(`watch delete ${quoted(listName)}`)}>Delete</button>}
          </div>
        </div>
        {naming && (
          <form className="flex flex-wrap items-center gap-2 border-t border-rule px-3 py-2" onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void runCommand(naming === "new" ? `watch new ${name.trim()}` : `watch rename ${quoted(listName)} to ${quoted(name.trim())}`);
            setNaming(null);
          }}>
            <label htmlFor={`${id}name`} className="text-quiet">{naming === "new" ? "Name the new list" : `Rename ${listName} to`}</label>
            <input id={`${id}name`} autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="field w-56" />
            <button type="submit" className="btn btn-primary">{naming === "new" ? "Create list" : "Rename list"}</button>
            <button type="button" className="btn" onClick={() => setNaming(null)}>Cancel</button>
          </form>
        )}
        <form className="flex items-center gap-2 border-t border-rule px-3 py-2" onSubmit={(e) => {
          e.preventDefault();
          if (!adding.trim()) return;
          void runCommand(`watch add ${adding.trim()} to ${quoted(listName)}`);
          setAdding("");
        }}>
          <label htmlFor={`${id}add`} className="sr-only">Tickers to add</label>
          <input id={`${id}add`} value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="NVDA, BTC, EUR/USD" className="field font-mono md:max-w-72" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
          <button type="submit" className="btn">Add tickers</button>
        </form>
      </section>

      <section ref={table} className="panel" aria-label={`${listName} prices`}>
        {order.length ? (
          <table className="sheet" data-list>
            <thead>
              <tr>
                <th>Symbol</th><th className="!text-left max-lg:hidden">Name</th><th>Last</th><th className="max-sm:hidden">Change</th><th>Day</th>
                <th className="max-xl:hidden">Volume</th><th className="max-md:hidden">1M</th><th className="max-md:hidden">YTD</th><th className="max-xl:hidden">Cap</th>
                <th className="max-lg:hidden">52-week range</th><th className="max-sm:hidden">30 days</th><th><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {order.map((r) => (
                <tr key={r.symbol} className="row" data-symbol={r.symbol}>
                  <td>
                    <Link data-nav href={`/i/${encodeURIComponent(r.symbol)}`} className="font-semibold after:absolute after:inset-0">{displaySymbol(r.symbol, r.assetClass)}</Link>{" "}
                    {mixed && <Sim source={r.quote?.source} />}
                    <span className="narrow block max-w-36 truncate text-xs text-quiet lg:hidden">{r.name}</span>
                  </td>
                  <td className="narrow max-w-52 truncate !text-left text-quiet max-lg:hidden">{r.name}</td>
                  <td><LivePrice symbol={r.symbol} initial={r.quote} className="font-semibold" /></td>
                  <td className="max-sm:hidden"><LiveChange symbol={r.symbol} initial={r.quote} /></td>
                  <td><LivePct symbol={r.symbol} initial={r.quote} /></td>
                  <td className="max-xl:hidden">{r.assetClass === "FX" ? <span className="text-quiet">–</span> : <LiveVolume symbol={r.symbol} initial={r.quote} />}</td>
                  <td className={`num max-md:hidden ${direction(r.month)}`}>{fmtPct(r.month, 1)}</td>
                  <td className={`num max-md:hidden ${direction(r.ytd)}`}>{fmtPct(r.ytd, 1)}</td>
                  <td className="num max-xl:hidden">{fmtCompact(r.cap)}</td>
                  <td className="max-lg:hidden"><MiniRange at={r.range} /></td>
                  <td className="max-sm:hidden"><Spark points={r.spark} width={80} height={20} className="ml-auto" /></td>
                  <td className="relative z-10 w-8">
                    <button type="button" className="px-1.5 text-base text-quiet hover:text-ink" aria-label={`Remove ${r.symbol} from ${listName}`} onClick={() => runCommand(`watch remove ${r.symbol} from ${quoted(listName)}`)}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title={`${listName} is empty`}>Add tickers above, or open any instrument and press <kbd className="key font-sans">+</kbd>.</Empty>
        )}
      </section>
    </div>
  );
}

/** A small ruled scale with the index at the current price. */
function MiniRange({ at }: { at: number | null }) {
  if (at === null) return <span className="text-quiet">–</span>;
  const x = Math.min(100, Math.max(0, at));
  return (
    <span className="relative ml-auto block h-3 w-24" title={`${Math.round(x)}% of the way from the 52-week low to the high`}>
      <span className="absolute inset-0 border-b border-rule-strong" style={{ backgroundImage: "repeating-linear-gradient(90deg, var(--rule-strong) 0 1px, transparent 1px 12px)", backgroundSize: "100% 5px", backgroundPosition: "bottom", backgroundRepeat: "no-repeat" }} />
      <span className="absolute top-0 h-3 w-[3px] -translate-x-1/2 bg-index" style={{ left: `${x}%` }} />
    </span>
  );
}

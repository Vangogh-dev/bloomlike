import Link from "next/link";
import { displaySymbol, fmtDate, fmtTime } from "@/lib/format";
import type { Instrument } from "@/lib/services/instruments";
import type { QuoteView } from "@/lib/services/quotes";
import { Sim } from "./bits";
import { LiveChange, LivePct, LivePrice } from "./live";
import { WatchButton, type Watching } from "./watch-button";

const KIND = { STOCK: "Stock", ETF: "Fund", CRYPTO: "Crypto", FX: "Currency pair" } as const;

/** Who this is and what it costs. The same on all of an instrument's screens. */
export function InstrumentHead({ instrument: i, quote, view, watching }: { instrument: Instrument; quote: QuoteView | null; view: "overview" | "chart" | "news"; watching: Watching }) {
  const base = `/i/${encodeURIComponent(i.symbol)}`;
  const label = displaySymbol(i.symbol, i.assetClass);
  const fx = i.assetClass === "FX";
  return (
    <header className="panel" data-page-symbol={i.symbol}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-4 pb-2 pt-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-baseline gap-x-3">
            <span className="wide text-2xl font-bold">{label}</span>
            <span className="text-base font-medium">{i.name}</span>
          </h1>
          <p className="text-xs text-quiet">{[KIND[i.assetClass], i.exchange, i.sector, i.industry].filter((x, k, a) => x && a.indexOf(x) === k).join(", ")}</p>
        </div>
        <div className="flex items-end gap-5">
          <div className="md:text-right">
            <div className="flex items-baseline gap-3 md:justify-end">
              <LivePrice symbol={i.symbol} initial={quote} className="text-2xl font-semibold" />
              <span className="flex gap-2 text-base font-semibold">
                <LiveChange symbol={i.symbol} initial={quote} />
                <LivePct symbol={i.symbol} initial={quote} />
              </span>
            </div>
            <p className="text-xs text-quiet">
              {fx ? "Daily reference rate" : i.currency}
              {quote && <>, {i.assetClass === "CRYPTO" && quote.source !== "sim" ? "change over 24 h" : fx ? fmtDate(quote.asOf) : `as of ${fmtTime(quote.asOf)} ET`}</>} <Sim source={quote?.source} />
            </p>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-rule px-2">
        <nav aria-label={`${label} screens`} className="flex">
          {([["overview", base, "Overview"], ["chart", `${base}/chart`, "Chart"], ["news", `${base}/news`, "News and filings"]] as const).map(([key, href, text]) => (
            <Link key={key} href={href} className="tab" aria-current={view === key ? "page" : undefined}>{text}</Link>
          ))}
        </nav>
        <WatchButton symbol={i.symbol} label={label} watching={watching} />
      </div>
    </header>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Gauge, Panel, Sim, Spark } from "@/components/bits";
import { Chart } from "@/components/chart";
import { InstrumentHead } from "@/components/instrument-head";
import { LivePct, LivePrice } from "@/components/live";
import { NewsRows } from "@/components/news-rows";
import { Streamed } from "@/components/skeleton";
import { db } from "@/lib/db";
import { displaySymbol, fmtCompact, fmtDate, fmtNum, fmtPct, fmtPlainPct, fmtPrice, direction, priceDigits } from "@/lib/format";
import { isLive, providersFor } from "@/lib/market/router";
import { loadChart } from "@/lib/services/chart";
import { loadInstrument } from "@/lib/services/instrument-page";
import { toRef, type Instrument } from "@/lib/services/instruments";
import { readNews, refreshInstrumentNews } from "@/lib/services/news";
import { getQuotes } from "@/lib/services/quotes";
import { ensureFundamentals } from "@/lib/services/universe";
import { requireUser } from "@/lib/session";

type Params = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const s = decodeURIComponent((await params).symbol).toUpperCase();
  return { title: s.replace(/-USD$/, "") };
}

export default function InstrumentPage(props: Params) {
  return <Streamed><InstrumentScreen {...props} /></Streamed>;
}

async function InstrumentScreen({ params }: Params) {
  const [{ symbol }, user] = await Promise.all([params, requireUser()]);
  const { instrument, quote, watching } = await loadInstrument(symbol, user.id);
  const ref = toRef(instrument);
  const fx = instrument.assetClass === "FX";

  const [chart] = await Promise.all([loadChart([instrument], "6M"), ensureFundamentals(ref)]);
  after(() => refreshInstrumentNews(instrument));
  const [metric, news, peers] = await Promise.all([
    db.metric.findUnique({ where: { instrumentId: instrument.id } }),
    readNews({ instrumentIds: [instrument.id], take: 8 }),
    findPeers(instrument),
  ]);
  const digits = priceDigits(quote?.price ?? 100);
  const m = metric;

  const facts: [string, string, string?][] = fx
    ? [
        ["1 week", fmtPct(m?.return1w)], ["1 month", fmtPct(m?.return1m)],
        ["Year to date", fmtPct(m?.returnYtd)], ["1 year", fmtPct(m?.return1y)],
        ["50-day average", fmtPrice(m?.sma50, digits)], ["200-day average", fmtPrice(m?.sma200, digits)],
      ]
    : [
        ["Market cap", fmtCompact(m?.marketCap)], ["Volume", fmtCompact(quote?.volume)],
        ...(instrument.assetClass === "STOCK"
          ? ([["P/E", m?.epsTtm != null && m.epsTtm <= 0 ? "Loss-making" : fmtNum(m?.peTtm)], ["EPS", fmtPrice(m?.epsTtm, 2)], ["Net margin", fmtPlainPct(m?.netMargin)], ["Revenue growth", fmtPct(m?.revenueGrowth, 1)]] as [string, string][])
          : []),
        ...(instrument.assetClass !== "CRYPTO" ? ([["Dividend yield", fmtPlainPct(m?.dividendYield, 2)], ["Beta", fmtNum(m?.beta, 2)]] as [string, string][]) : []),
        ["Average volume", fmtCompact(m?.avgVolume)], ["Previous close", fmtPrice(quote?.previousClose, digits)],
        ["50-day average", fmtPrice(m?.sma50, digits)], ["200-day average", fmtPrice(m?.sma200, digits)],
      ];
  const noFundamentals = instrument.assetClass === "STOCK" && isLive("STOCK") && !m?.fundSource && !providersFor("fundamentals", "STOCK").length;

  return (
    <div className="space-y-3 max-md:space-y-2">
      <InstrumentHead instrument={instrument} quote={quote} view="overview" watching={watching} />

      <div className="grid items-start gap-3 max-md:gap-2 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="panel" aria-label="Price chart">
          <Chart key={instrument.symbol} initial={chart} quote={quote} height={Math.max(300, 114 + Math.ceil(facts.length / 2) * 51)} />
        </section>
        <Panel title="Statistics" aside={<Sim source={m?.fundSource ?? m?.techSource} />}>
          <div className="space-y-3 px-3 py-3">
            {!fx && <Gauge label={instrument.assetClass === "CRYPTO" ? "24-hour range" : "Day range"} low={quote?.low ?? null} high={quote?.high ?? null} value={quote?.price ?? null} digits={digits} />}
            <Gauge label="52-week range" low={m?.low52w ?? null} high={m?.high52w ?? null} value={quote?.price ?? null} digits={digits} />
          </div>
          <dl className="grid grid-cols-2 border-t border-rule">
            {facts.map(([label, value]) => (
              <div key={label} className="border-b border-rule/50 px-3 py-1.5 odd:border-r">
                <dt className="narrow truncate text-xs text-quiet">{label}</dt>
                <dd className="num font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {noFundamentals && <p className="px-3 py-2 text-xs text-quiet">Company figures need a free Finnhub key. See <Link href="/usage" className="link">usage</Link>.</p>}
        </Panel>
      </div>

      {!fx && (
        <dl className="panel grid grid-cols-4 divide-x divide-rule/60">
          {([["1 week", m?.return1w], ["1 month", m?.return1m], ["Year to date", m?.returnYtd], ["1 year", m?.return1y]] as const).map(([label, v]) => (
            <div key={label} className="px-3 py-2">
              <dt className="narrow truncate text-xs text-quiet">{label}</dt>
              <dd className={`num text-base font-semibold ${direction(v)}`}>{fmtPct(v, 1)}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="grid items-start gap-3 max-md:gap-2 lg:grid-cols-2">
        <Panel title="News" aside={<Link href={`/i/${encodeURIComponent(instrument.symbol)}/news`} className="hover:text-ink">All</Link>}>
          <NewsRows items={news} own={instrument.symbol} empty="No headlines about this one yet." />
        </Panel>
        <Panel title={peers.title} aside={peers.query ? <Link href={`/screen?q=${encodeURIComponent(peers.query)}`} className="hover:text-ink">Open as a screen</Link> : undefined}>
          <ul data-list className="py-1">
            {peers.rows.map((p) => (
              <li key={p.symbol} data-symbol={p.symbol} className="row flex items-center gap-2 px-3 py-1 max-md:py-2">
                <Link data-nav href={`/i/${encodeURIComponent(p.symbol)}`} className="w-16 shrink-0 font-semibold after:absolute after:inset-0">{displaySymbol(p.symbol, p.assetClass)}</Link>
                <span className="narrow min-w-0 flex-1 truncate text-quiet">{p.name}</span>
                <Spark points={p.spark} width={56} height={18} className="max-sm:hidden" />
                <LivePrice symbol={p.symbol} initial={p.quote} />
                <LivePct symbol={p.symbol} initial={p.quote} className="w-16 text-right" />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {(instrument.headquarters || instrument.cik) && (
        <p className="px-1 text-xs text-quiet">
          {[instrument.headquarters && `Based in ${instrument.headquarters}`, instrument.cik && `SEC filer number ${instrument.cik}`, m?.fundAt && `Company figures from ${fmtDate(m.fundAt)}`].filter(Boolean).join(". ")}.
        </p>
      )}
    </div>
  );
}

/** Same industry first, topped up from the sector; same asset class when there is neither. */
async function findPeers(i: Instrument) {
  const take = 8;
  const pick = (where: object, n: number) =>
    db.instrument.findMany({ where: { assetClass: i.assetClass, id: { not: i.id }, ...where }, include: { metric: true }, orderBy: [{ metric: { marketCap: { sort: "desc", nulls: "last" } } }, { rank: "asc" }], take: n });
  let rows = i.assetClass === "STOCK" && i.industry ? await pick({ industry: i.industry }, take) : [];
  if (rows.length < take) {
    const more = await pick({ ...(i.assetClass === "STOCK" && i.sector ? { sector: i.sector } : {}), NOT: { id: { in: rows.map((r) => r.id) } } }, take - rows.length);
    rows = [...rows, ...more];
  }
  const quotes = await getQuotes(rows.map(toRef));
  return {
    title: i.assetClass === "STOCK" ? "Peers" : { ETF: "Other funds", CRYPTO: "Other coins", FX: "Other pairs" }[i.assetClass],
    query: i.sector && i.assetClass === "STOCK" ? `sector:${i.sector.toLowerCase().replace(/ /g, "-")} sort:-cap` : i.assetClass === "STOCK" ? null : `type:${i.assetClass.toLowerCase()}`,
    rows: rows.map((r) => ({ symbol: r.symbol, name: r.name, assetClass: r.assetClass, spark: r.metric?.spark ?? [], quote: quotes.get(r.symbol) ?? null })),
  };
}

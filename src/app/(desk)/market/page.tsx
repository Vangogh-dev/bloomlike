import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Panel, Sim, Spark } from "@/components/bits";
import { LivePct, LivePrice } from "@/components/live";
import { MoverList, SectorList } from "@/components/movers";
import { NewsRows } from "@/components/news-rows";
import { Streamed } from "@/components/skeleton";
import { displaySymbol, fmtCompact } from "@/lib/format";
import { loadBoard, quoteOf } from "@/lib/services/board";
import { readNews, refreshFeed } from "@/lib/services/news";
import type { ScreenRow } from "@/lib/services/screen";
import { refreshUniverse, universeIsOutdated } from "@/lib/services/universe";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Market" };

export default function MarketPage() {
  return <Streamed><MarketScreen /></Streamed>;
}

async function MarketScreen() {
  await requireUser();
  // First visit of a new session waits for fresh prices; after that they renew in the background.
  if (await universeIsOutdated()) await refreshUniverse();
  else after(refreshUniverse);
  after(refreshFeed);

  const [board, news] = await Promise.all([loadBoard(), readNews({ take: 9 })]);
  const { breadth } = board;
  // When everything is simulated the header already says so.
  const mixed = board.benchmarks.some((b) => b.quote && b.quote.source !== "sim");

  return (
    <div className="space-y-3 max-md:space-y-2">
      <h1 className="sr-only">Market</h1>
      <ul data-list className="panel grid grid-cols-2 sm:grid-cols-4 2xl:grid-cols-8" aria-label="Benchmarks">
        {board.benchmarks.map((b) => (
          <li key={b.symbol} data-symbol={b.symbol} className="row border-b border-r border-rule/60 px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <Link data-nav href={`/i/${encodeURIComponent(b.symbol)}`} className="truncate font-semibold after:absolute after:inset-0">{displaySymbol(b.symbol, b.assetClass)}</Link>
              <LivePct symbol={b.symbol} initial={b.quote} />
            </div>
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <LivePrice symbol={b.symbol} initial={b.quote} className="text-base font-semibold" />
                <div className="narrow flex items-center gap-1 text-xs text-quiet"><span className="truncate">{b.name}</span>{mixed && <span className="shrink-0"><Sim source={b.quote?.source} /></span>}</div>
              </div>
              <Spark points={b.spark} width={64} height={26} className="shrink-0 max-[380px]:hidden" />
            </div>
          </li>
        ))}
      </ul>

      <div className="grid items-start gap-3 max-md:gap-2 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="Sectors" aside="Today, by sector fund" className="md:max-xl:col-span-2">
          <SectorList rows={board.sectors.flatMap((x) => (x.quote ? [{ symbol: x.symbol, name: x.name, assetClass: "ETF" as const, quote: x.quote }] : []))} />
        </Panel>
        <Panel title="Rising" aside="Over $10B"><MoverList rows={board.up.map(mover)} sort="up" /></Panel>
        <Panel title="Falling" aside="Over $10B"><MoverList rows={board.down.map(mover)} sort="down" /></Panel>
      </div>

      <div className="grid items-start gap-3 max-md:gap-2 xl:grid-cols-3">
        <Panel title="Headlines" aside={<Link href="/news" className="hover:text-ink">All news</Link>} className="xl:col-span-2">
          <NewsRows items={news} />
        </Panel>
        <div className="grid gap-3 max-md:gap-2 md:grid-cols-2 xl:grid-cols-1">
          <Panel title="Breadth" aside="US stocks tracked">
            <div className="space-y-3 px-3 py-3">
              <Split a={breadth.up} b={breadth.down} left="rising" right="falling" />
              <Split a={breadth.above} b={breadth.rated - breadth.above} left="above 200-day average" right="below" />
              <Split a={breadth.highs} b={breadth.lows} left="at a 52-week high" right="at a low" />
            </div>
          </Panel>
          <Panel title="Most traded" aside="By dollar value">
            <MoverList rows={board.active.map((r) => ({ ...mover(r), value: `$${fmtCompact(r.value)}` }))} sort="none" />
          </Panel>
        </div>
      </div>
    </div>
  );
}

const mover = (r: ScreenRow) => ({ symbol: r.symbol, name: r.name, assetClass: r.assetClass, quote: quoteOf(r) });

function Split({ a, b, left, right }: { a: number; b: number; left: string; right: string }) {
  const total = a + b || 1;
  return (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-xs">
        <span><span className="num text-sm font-semibold">{a}</span> <span className="text-quiet">{left}</span></span>
        <span><span className="num text-sm font-semibold">{b}</span> <span className="text-quiet">{right}</span></span>
      </div>
      <div className="flex h-1.5 gap-0.5" aria-hidden="true">
        <div className="bg-up" style={{ width: `${(a / total) * 100}%` }} />
        <div className="flex-1 bg-down" />
      </div>
    </div>
  );
}

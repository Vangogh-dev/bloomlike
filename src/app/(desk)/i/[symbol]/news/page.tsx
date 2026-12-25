import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/bits";
import { InstrumentHead } from "@/components/instrument-head";
import { NewsDesk } from "@/components/news-desk";
import { Streamed } from "@/components/skeleton";
import { demoOnly } from "@/lib/market/router";
import { daysAgo, ensureBars } from "@/lib/services/bars";
import { loadInstrument } from "@/lib/services/instrument-page";
import { toRef } from "@/lib/services/instruments";
import { readNews, refreshInstrumentNews } from "@/lib/services/news";
import { requireUser } from "@/lib/session";

type Props = { params: Promise<{ symbol: string }>; searchParams: Promise<{ topic?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${decodeURIComponent((await params).symbol).toUpperCase().replace(/-USD$/, "")} news` };
}

export default function InstrumentNewsPage(props: Props) {
  return <Streamed><InstrumentNewsScreen {...props} /></Streamed>;
}

async function InstrumentNewsScreen({ params, searchParams }: Props) {
  const [{ symbol }, { topic }, user] = await Promise.all([params, searchParams, requireUser()]);
  const { instrument, quote, watching } = await loadInstrument(symbol, user.id);
  await Promise.all([refreshInstrumentNews(instrument), ensureBars([toRef(instrument)], "D1", daysAgo(730))]);
  const filings = topic === "filings";
  const items = await readNews({ instrumentIds: [instrument.id], topic: filings ? "filings" : undefined, take: 100 });
  const base = `/i/${encodeURIComponent(instrument.symbol)}/news`;

  return (
    <div className="space-y-3 max-md:space-y-2">
      <InstrumentHead instrument={instrument} quote={quote} view="news" watching={watching} />
      {instrument.assetClass === "STOCK" && (
        <nav aria-label="Kind" className="panel flex px-2">
          <Link href={base} className="tab" aria-current={filings ? undefined : "page"}>Everything</Link>
          <Link href={`${base}?topic=filings`} className="tab" aria-current={filings ? "page" : undefined}>Filings only</Link>
        </nav>
      )}
      <NewsDesk
        key={`${instrument.symbol}|${topic}`} items={items} own={instrument.symbol} now={new Date().toISOString()}
        empty={
          filings ? (
            demoOnly() ? <Empty title="No filings in demo mode">Filings are real documents, so there are none to simulate. Set DATA_MODE=auto and SEC_CONTACT to read them.</Empty>
            : !process.env.SEC_CONTACT ? <Empty title="Filings are switched off">They are free, but the SEC asks automated readers to say who they are. Set SEC_CONTACT to your name and email and restart.</Empty>
            : <Empty title="No filings found">{instrument.cik ? "EDGAR may be out of reach right now. Try again in a few minutes." : "This company does not file with the SEC under a number we know."}</Empty>
          ) : <Empty title="Nothing on this one yet">Notes appear when the price does something worth writing down.</Empty>
        }
      />
    </div>
  );
}

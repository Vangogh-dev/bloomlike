import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Empty } from "@/components/bits";
import { NewsDesk } from "@/components/news-desk";
import { Streamed } from "@/components/skeleton";
import { db } from "@/lib/db";
import { demoOnly } from "@/lib/market/router";
import { TOPICS, type Topic } from "@/lib/market/types";
import { findSector } from "@/lib/screen/parse";
import { candidates } from "@/lib/services/instruments";
import { readNews, refreshFeed } from "@/lib/services/news";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "News" };

const LABEL: Record<Topic, string> = { market: "Market", stocks: "Stocks", sectors: "Sectors", crypto: "Crypto", fx: "FX", filings: "Filings" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function NewsPage(props: Props) {
  return <Streamed><NewsScreen {...props} /></Streamed>;
}

async function NewsScreen({ searchParams }: Props) {
  await requireUser();
  const query = await searchParams;
  const get = (k: string) => (typeof query[k] === "string" ? (query[k] as string).trim().slice(0, 100) : "");
  let q = get("q");
  let topic = (TOPICS as readonly string[]).includes(get("topic")) ? (get("topic") as Topic) : undefined;
  after(refreshFeed);

  // "news crypto" means the topic, "news NVDA" the ticker, "news energy" the sector.
  if (!topic && (TOPICS as readonly string[]).includes(q.toLowerCase())) {
    topic = q.toLowerCase() as Topic;
    q = "";
  }
  const instruments = q && !q.includes(" ") ? await db.instrument.findMany({ where: { symbol: { in: candidates(q) } }, select: { id: true } }) : [];
  const text = q && !instruments.length ? (findSector(q) ?? q) : undefined;
  const items = await readNews({ topic, text, instrumentIds: instruments.length ? instruments.map((i) => i.id) : undefined, take: 120 });

  const openId = get("open");
  // A linked story may be older than the page; make sure it is there.
  const extra = openId && !items.some((i) => i.id === openId) ? (await readNews({ take: 400 })).filter((i) => i.id === openId) : [];

  return (
    <div className="space-y-3 max-md:space-y-2">
      <div className="panel flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2">
        <h1 className="sr-only">News</h1>
        <nav aria-label="Topics" className="flex overflow-x-auto">
          <Link href="/news" className="tab" aria-current={!topic && !q ? "page" : undefined}>All</Link>
          {TOPICS.map((t) => <Link key={t} href={`/news?topic=${t}`} className="tab" aria-current={topic === t ? "page" : undefined}>{LABEL[t]}</Link>)}
        </nav>
        <form action="/news" className="flex items-center gap-2 py-1.5 max-md:w-full max-md:px-1">
          <input name="q" aria-label="Search headlines" defaultValue={q} key={q} placeholder="Ticker, company or word" className="field md:w-56" />
          <button type="submit" className="btn">Search</button>
        </form>
      </div>
      <NewsDesk
        key={`${topic}|${q}|${openId}`}
        items={[...extra, ...items]} openId={openId || undefined} now={new Date().toISOString()}
        empty={
          topic === "filings" && demoOnly()
            ? <Empty title="No filings in demo mode">Filings are real documents, so there are none to simulate. Set DATA_MODE=auto and SEC_CONTACT to read them.</Empty>
            : topic === "filings" && !process.env.SEC_CONTACT
            ? <Empty title="Filings are switched off">The SEC asks automated readers to say who they are. Set SEC_CONTACT to your name and email, then open a stock&apos;s news.</Empty>
            : <Empty title="No headlines match">{q ? <>Nothing stored mentions “{q}”. <Link href="/news" className="link">Show everything</Link></> : "New items arrive every ten minutes while someone is reading."}</Empty>
        }
      />
    </div>
  );
}

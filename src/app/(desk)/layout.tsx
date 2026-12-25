import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Key, Panel, Sim } from "@/components/bits";
import { CommandBar } from "@/components/command-bar";
import { Mark, Wordmark } from "@/components/logo";
import { KeyHints, MarketClock, ScaleNav, TabBar } from "@/components/nav";
import { Rail } from "@/components/rail";
import { ThemeSync } from "@/components/theme-sync";
import { fmtStamp } from "@/lib/format";
import { toRef } from "@/lib/services/instruments";
import { readNews } from "@/lib/services/news";
import { getQuotes, simulatedMarkets } from "@/lib/services/quotes";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export default function DeskLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Frame command={<div className="h-10 flex-1 border border-rule-strong bg-well max-md:h-11" />} />}>
      <Desk>{children}</Desk>
    </Suspense>
  );
}

async function Desk({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <ThemeSync theme={user.theme} />
      <Frame
        command={<CommandBar typeAnywhere={user.typeAnywhere} />}
        nav={<Suspense><ScaleNav /></Suspense>}
        status={<Suspense><Status name={user.name} /></Suspense>}
        rail={<Suspense fallback={<div className="panel h-80" />}><SideRail userId={user.id} activeId={user.activeWatchlistId} /></Suspense>}
      >
        {children}
      </Frame>
      <Suspense><TabBar /></Suspense>
    </>
  );
}

function Frame({ command, nav, status, rail, children }: { command: ReactNode; nav?: ReactNode; status?: ReactNode; rail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 bg-bench">
        <div className="flex items-center gap-4 px-4 pt-2.5 max-md:gap-3 max-md:px-3 max-md:pb-2">
          <Link href="/market" aria-label="Vernier, market board" className="shrink-0">
            <Wordmark className="max-md:hidden" />
            <Mark className="size-7 md:hidden" />
          </Link>
          {command}
          <div className="hidden shrink-0 text-xs md:block">{status}</div>
        </div>
        <div className="ruled mt-1 hidden h-9 items-start justify-between border-b border-rule-strong px-1 md:flex">
          {nav}
          <div className="px-3 pt-1 text-xs"><MarketClock /></div>
        </div>
        <div className="ruled flex items-start border-b border-rule-strong px-3 pb-3 text-xs md:hidden">{status}</div>
      </header>
      <div className="flex flex-1 items-start gap-3 p-3 max-md:p-0 max-md:pb-20 md:pb-12">
        <main className="min-w-0 flex-1">{children}</main>
        <aside className="sticky top-[6.4rem] hidden w-72 shrink-0 space-y-3 rail:block" aria-label="Side rail">{rail}</aside>
      </div>
      <footer className="fixed inset-x-0 bottom-0 z-30 hidden h-8 items-center border-t border-rule bg-bench px-4 md:flex">
        <Suspense><KeyHints /></Suspense>
      </footer>
    </div>
  );
}

async function Status({ name }: { name: string }) {
  // Goes by what is stored, not by what is configured: a live source may never have answered.
  const simulated = await simulatedMarkets();
  return (
    <div className="flex w-full items-center justify-between gap-3">
      {simulated.length > 0 && (
        <Link href="/usage" className="flex items-center gap-1.5 text-quiet hover:text-ink">
          <Sim source="sim" />
          {simulated.length === 3 ? "All prices simulated" : `${simulated.join(" and ").replace(/^./, (c) => c.toUpperCase())} simulated`}
        </Link>
      )}
      <Link href="/settings" className="ml-auto font-semibold hover:text-index">{name}</Link>
    </div>
  );
}

async function SideRail({ userId, activeId }: { userId: string; activeId: string | null }) {
  const lists = await db.watchlist.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: { items: { orderBy: [{ position: "asc" }, { addedAt: "asc" }], include: { instrument: true } } },
  });
  const instruments = [...new Map(lists.flatMap((l) => l.items.map((i) => [i.instrumentId, i.instrument]))).values()];
  const open = lists.find((l) => l.id === activeId) ?? lists[0];
  const [quotes, news] = await Promise.all([
    getQuotes(instruments.map(toRef)),
    open?.items.length ? readNews({ instrumentIds: open.items.map((i) => i.instrumentId), take: 6 }) : [],
  ]);
  const now = new Date();
  const mixed = news.some((n) => n.source !== "sim");
  return (
    <>
      <Rail
        activeId={activeId}
        quotes={Object.fromEntries(quotes)}
        lists={lists.map((l) => ({ id: l.id, name: l.name, items: l.items.map(({ instrument: i }) => ({ symbol: i.symbol, assetClass: i.assetClass, name: i.name })) }))}
      />
      {news.length > 0 && <Panel title={`About ${open.name}`} aside={<Link href="/news" className="hover:text-ink">All news</Link>}>
        <ul data-list>
          {news.map((n) => (
            <li key={n.id} className="row border-b border-rule/50 px-3 py-2 last:border-0">
              <Link data-nav href={`/news?open=${n.id}`} className="leading-snug after:absolute after:inset-0">{n.headline}</Link>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-quiet"><span className="num">{fmtStamp(n.publishedAt, now)}</span>{n.publisher}{mixed && <Sim source={n.source} />}</div>
            </li>
          ))}
        </ul>
      </Panel>}
      <p className="px-1 text-xs text-quiet">Press <Key>?</Key> for every command and key.</p>
    </>
  );
}

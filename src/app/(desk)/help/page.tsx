import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/bits";
import { Streamed } from "@/components/skeleton";
import { TryCommand } from "@/components/try-command";
import { FUNCTIONS, INSTRUMENT_VERBS } from "@/lib/command/parse";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Help" };

const KEYS: [string, [string, string][]][] = [
  ["Anywhere", [["A – Z", "Start a command"], ["/", "Go to the command bar"], ["↑ ↓", "Move through a list"], ["← →", "Move between lists"], ["Enter", "Open the row"], ["+", "Add to your open watchlist"], ["-", "Take off your open watchlist"], ["[ ]", "Previous or next watchlist"], ["Esc", "Let go"], ["?", "This page"]]],
  ["In the command bar", [["↑ ↓", "Choose a suggestion, or a recent command when empty"], ["Tab", "Complete"], ["Enter", "Run what the first line says"]]],
  ["On a chart", [["1 – 8", "1D, 5D, 1M, 3M, 6M, YTD, 1Y, 5Y"], ["← →", "Read bar by bar; Shift moves ten"], ["↑ ↓", "Zoom in and out"], ["Esc", "Reset"]]],
  ["On a watchlist", [["Shift ↑ ↓", "Move the row"], ["-", "Remove the row"]]],
];

export default function HelpPage() {
  return <Streamed><HelpScreen /></Streamed>;
}

async function HelpScreen() {
  const user = await requireUser();
  return (
    <div className="space-y-3 max-md:space-y-2">
      <section className="panel px-4 py-4">
        <h1 className="wide text-xl font-bold">Letters write commands. Everything else drives the screen.</h1>
        <p className="mt-1.5 max-w-prose text-base">
          {user.typeAnywhere ? "Start typing from any screen and you are in the command bar." : "Press / to reach the command bar."} Commands are plain words, any clear abbreviation works, and the first line under the bar says what Enter will do. Select an example to load it.
        </p>
        <p className="mt-3 flex gap-4 md:hidden"><Link href="/usage" className="link">Data usage</Link><Link href="/settings" className="link">Settings</Link></p>
      </section>
      <div className="grid items-start gap-3 max-md:gap-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-3 max-md:space-y-2">
          <Commands title="Start with a ticker" aside="Stocks, funds, coins and currency pairs" rows={INSTRUMENT_VERBS} />
          <Commands title="Or start with a word" rows={FUNCTIONS} />
          <Panel title="More to try">
            <ul className="grid gap-x-6 gap-y-1.5 px-3 py-3 sm:grid-cols-2">
              {["NVDA", "BTC chart 5d candles", "EUR/USD", "chart AAPL MSFT GOOGL ytd", "screen sector:energy pe<14", "screen type:etf sort:-ytd", "watch new Energy", "watch add XOM CVX TTE to Energy", "news crypto", "screen price>sma200 ytd>20 save as Trend"].map((c) => <li key={c}><TryCommand text={c} /></li>)}
            </ul>
          </Panel>
        </div>
        <Panel title="Keys">
          {KEYS.map(([where, keys]) => (
            <section key={where} className="border-b border-rule/60 px-3 py-3 last:border-0">
              <h3 className="mb-1.5 text-xs font-semibold">{where}</h3>
              <dl className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-y-1.5">
                {keys.map(([k, what]) => (
                  <div key={k} className="contents"><dt><kbd className="key font-sans">{k}</kbd></dt><dd>{what}</dd></div>
                ))}
              </dl>
            </section>
          ))}
        </Panel>
      </div>
    </div>
  );
}

function Commands({ title, aside, rows }: { title: string; aside?: string; rows: typeof FUNCTIONS }) {
  return (
    <Panel title={title} aside={aside}>
      <dl>
        {rows.map((r) => (
          <div key={r.name} className="grid gap-x-4 border-b border-rule/50 px-3 py-1.5 last:border-0 sm:grid-cols-[14rem_minmax(0,1fr)]">
            <dt><TryCommand text={r.usage} /></dt>
            <dd className="text-quiet">{r.summary}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

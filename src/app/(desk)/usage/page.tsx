import type { Metadata } from "next";
import { Panel, Sim } from "@/components/bits";
import { Streamed } from "@/components/skeleton";
import { fmtCompact, fmtStamp } from "@/lib/format";
import { loadUsage, type ProviderUsage } from "@/lib/services/usage";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Usage" };

const STATE = {
  on: ["On", "bg-up"], paused: ["Paused after errors", "bg-down"],
  "needs-key": ["Not set up", "border border-rule-strong"], off: ["Off in demo mode", "border border-rule-strong"],
} as const;
const SOURCE: Record<string, string> = { sim: "Simulator", coinbase: "Coinbase Exchange", ecb: "ECB rates", alpaca: "Alpaca", finnhub: "Finnhub" };

export default function UsagePage() {
  return <Streamed><UsageScreen /></Streamed>;
}

async function UsageScreen() {
  await requireUser();
  const u = await loadUsage();
  const now = new Date();
  const total = u.spent + u.saved;
  return (
    <div className="space-y-3 max-md:space-y-2">
      <section className="panel px-4 py-4">
        <h1 className="wide text-xl font-bold">Data budget</h1>
        <p className="mt-1 max-w-prose text-base">
          Every screen reads your own database. Sources are only called when something stored is too old, and never past the limits below.
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-y-3 sm:grid-cols-4">
          {([["API calls today", u.spent.toLocaleString("en-US")], ["Calls avoided today", u.saved.toLocaleString("en-US")], ["Answered from storage", total ? `${Math.round((u.saved / total) * 100)}%` : "–"], ["Paid for", "$0"]]).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-quiet">{k}</dt><dd className="text-xl font-semibold">{v}</dd></div>
          ))}
        </dl>
      </section>

      <Panel title="Sources" aside="Counters reset at midnight UTC">
        <ul>
          {u.providers.map((p) => <Provider key={p.id} p={p} />)}
          <li className="flex flex-wrap items-baseline gap-x-3 px-4 py-3">
            <span className="font-semibold">Simulator</span> <Sim source="sim" />
            <span className="text-quiet">Fills in for any market without a live source, so the desk works offline. It makes no calls.</span>
          </li>
        </ul>
      </Panel>

      <div className="grid items-start gap-3 max-md:gap-2 lg:grid-cols-2">
        <Panel title="In your database">
          <dl className="grid grid-cols-3 px-4 py-3">
            {([["Quotes", u.stored.quotes], ["Price bars", u.stored.bars], ["Headlines", u.stored.news]] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-quiet">{k}</dt><dd className="text-lg font-semibold">{v.toLocaleString("en-US")}</dd></div>
            ))}
          </dl>
          <table className="sheet border-t border-rule">
            <thead><tr><th>Prices now come from</th><th>Instruments</th><th>Last fetched</th></tr></thead>
            <tbody>
              {u.sources.map((s) => (
                <tr key={s.source}><td>{SOURCE[s.source] ?? s.source} <Sim source={s.source} /></td><td className="num">{s.count}</td><td className="num">{s.latest ? `${fmtStamp(s.latest, now)} ET` : "–"}</td></tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="How often things are fetched">
          <table className="sheet">
            <thead><tr><th>What</th><th>Market open</th><th>Market closed</th></tr></thead>
            <tbody>
              {[["Stock and fund quotes", "15 s, while on screen", "Once after the close"], ["Crypto quotes", "15 s, while on screen", "Never closes"], ["FX rates", "Hourly", "Hourly"], ["Daily bars", "10 min, while on screen", "Once after the close"], ["Headlines", "10 min", "10 min"], ["Company figures", "Daily", "Daily"], ["Screens", "No calls", "No calls"]].map((r) => (
                <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i ? "text-quiet" : ""}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      <p className="px-1 text-xs text-quiet max-md:px-3">Free plans are for personal use. Showing their prices to the public needs a licence from the source.</p>
    </div>
  );
}

function Provider({ p }: { p: ProviderUsage }) {
  const [text, dot] = STATE[p.state];
  return (
    <li className="grid gap-x-6 gap-y-2 border-b border-rule/60 px-4 py-3 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-semibold">{p.label}</span>
          <span className="flex items-center gap-1.5 text-xs text-quiet"><span className={`size-2 rounded-full ${dot}`} aria-hidden="true" />{text}</span>
        </div>
        <p className="text-quiet">{p.purpose}</p>
        {p.state === "needs-key" && (
          <p className="mt-1 text-xs">
            Set {p.envVars.map((v, i) => <span key={v}>{i > 0 && " and "}<code className="font-mono">{v}</code></span>)} to switch it on.{" "}
            {p.signupUrl && <a className="link" href={p.signupUrl} target="_blank" rel="noopener noreferrer">Get a free key</a>}
          </p>
        )}
        {p.lastError && p.state !== "off" && <p className="mt-1 text-xs">{p.lastError} Stored data is shown meanwhile.</p>}
      </div>
      <div className="space-y-2">
        <Meter label="Today" used={p.day.used} limit={p.day.limit} />
        <Meter label="This minute" used={p.minute.used} limit={p.minute.limit} />
      </div>
    </li>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="text-quiet">{label}</span><span className="num">{used.toLocaleString("en-US")} of {fmtCompact(limit)}</span></div>
      <div className="mt-0.5 h-1.5 bg-index-wash" role="meter" aria-label={`${label}: calls used`} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <div className={`h-full ${pct > 85 ? "bg-down" : "bg-index"}`} style={{ width: `${used ? Math.max(1.5, pct) : 0}%` }} />
      </div>
    </div>
  );
}

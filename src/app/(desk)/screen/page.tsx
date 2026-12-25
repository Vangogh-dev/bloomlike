import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Empty, Sim, Spark } from "@/components/bits";
import { LivePct, LivePrice } from "@/components/live";
import { ScreenForm } from "@/components/screen-form";
import { Streamed } from "@/components/skeleton";
import { db } from "@/lib/db";
import { direction, displaySymbol, fmtCompact, fmtNum, fmtPct, fmtPlainPct, fmtPrice } from "@/lib/format";
import { FIELDS, PRESETS, type FieldDef } from "@/lib/screen/fields";
import { parseScreen, type ScreenQuery } from "@/lib/screen/parse";
import { quoteOf } from "@/lib/services/board";
import { runScreen } from "@/lib/services/screen";
import { refreshUniverse, universeIsOutdated } from "@/lib/services/universe";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Screen" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const BASE = ["price", "day", "cap", "pe", "yield", "ytd", "year"];
const byKey = new Map(FIELDS.map((f) => [f.key, f]));

/** Standard columns plus whatever the query mentions. */
function columnsFor(q: ScreenQuery): FieldDef[] {
  const base = q.types === "ANY" || q.types.includes("STOCK") ? BASE : ["price", "day", "week", "month", "ytd", "year", ...(q.types.includes("FX") ? [] : ["cap"])];
  const used = [...q.filters.flatMap((f) => [f.field, ...(typeof f.value === "object" ? [f.value.field] : [])]), q.sort.field];
  return [...new Set([...base, ...used])].map((k) => byKey.get(k)!);
}

function show(f: FieldDef, v: number | null): string {
  switch (f.format) {
    case "price": return fmtPrice(v);
    case "pct": return fmtPct(v, 1);
    case "plainPct": return fmtPlainPct(v);
    case "compact": return fmtCompact(v);
    case "number": return fmtNum(v, f.key === "beta" ? 2 : f.key === "range" ? 0 : 1);
  }
}

/** The same screen sorted by another column; clicking the current one reverses it. */
function sortHref(query: string, q: ScreenQuery, key: string): string {
  const desc = q.sort.field === key ? !q.sort.desc : true;
  const rest = query.replace(/\bsort:\S*/gi, "").replace(/\s+/g, " ").trim();
  return `/screen?q=${encodeURIComponent(`${rest} sort:${desc ? "-" : "+"}${key}`.trim())}`;
}

export default function ScreenPage(props: Props) {
  return <Streamed><ScreenScreen {...props} /></Streamed>;
}

async function ScreenScreen({ searchParams }: Props) {
  const user = await requireUser();
  const { q: raw } = await searchParams;
  const query = (typeof raw === "string" ? raw : PRESETS[0].query).slice(0, 300);
  if (await universeIsOutdated()) await refreshUniverse();
  else after(refreshUniverse);

  const parsed = parseScreen(query);
  const [result, saved] = await Promise.all([
    runScreen(parsed),
    db.screen.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, select: { name: true, query: true } }),
  ]);
  const columns = columnsFor(parsed);
  const kind = parsed.types === "ANY" ? "instruments" : { STOCK: "stocks", ETF: "funds", CRYPTO: "coins", FX: "pairs" }[parsed.types[0]];

  return (
    <div className="space-y-3 max-md:space-y-2">
      <h1 className="sr-only">Screen</h1>
      <ScreenForm key={query} query={query} saved={saved} />
      {parsed.errors.length > 0 && (
        <ul className="panel border-down px-3 py-2" role="alert">
          {parsed.errors.map((e) => <li key={e}>{e}</li>)}
          {parsed.filters.length > 0 && <li className="text-quiet">The rest of the screen was applied.</li>}
        </ul>
      )}
      <section className="panel" aria-label="Results">
        <div className="panel-head">
          <h2 className="panel-title whitespace-nowrap"><span className="num">{result.total}</span> of <span className="num">{result.universe}</span> {kind} match</h2>
          <span className="text-xs text-quiet">
            {result.total > result.rows.length ? `First ${result.rows.length} shown. ` : ""}<span className="max-md:hidden">Runs on stored data, no API calls</span> <Sim source={result.rows[0]?.source} />
          </span>
        </div>
        {result.rows.length ? (
          <div className="overflow-x-auto">
            <table className="sheet" data-list>
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-plate">Symbol</th>
                  <th className="!text-left max-md:hidden">Name</th>
                  {columns.map((c) => (
                    <th key={c.key} title={c.help} aria-sort={parsed.sort.field === c.key ? (parsed.sort.desc ? "descending" : "ascending") : undefined}>
                      <Link href={sortHref(query, parsed, c.key)} className={parsed.sort.field === c.key ? "font-semibold text-ink" : "hover:text-ink"}>
                        {c.head}{parsed.sort.field === c.key ? (parsed.sort.desc ? " ↓" : " ↑") : ""}
                      </Link>
                    </th>
                  ))}
                  <th className="max-lg:hidden">30 days</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.symbol} className="row" data-symbol={r.symbol}>
                    <td className="sticky left-0 z-10 bg-inherit max-md:bg-plate"><Link data-nav href={`/i/${encodeURIComponent(r.symbol)}`} className="font-semibold after:absolute after:inset-0">{displaySymbol(r.symbol, r.assetClass)}</Link></td>
                    <td className="narrow max-w-56 truncate !text-left text-quiet max-md:hidden">{r.name}</td>
                    {columns.map((c) => (
                      <td key={c.key}>
                        {c.key === "price" ? <LivePrice symbol={r.symbol} initial={quoteOf(r)} />
                          : c.key === "day" ? <LivePct symbol={r.symbol} initial={quoteOf(r)} />
                          : <span className={`num ${c.format === "pct" ? direction(r.values[c.key]) : ""}`}>{show(c, r.values[c.key])}</span>}
                      </td>
                    ))}
                    <td className="max-lg:hidden"><Spark points={r.spark} width={72} height={18} className="ml-auto" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Nothing passes every filter">Loosen one of them, or start from a preset above.</Empty>
        )}
      </section>
    </div>
  );
}

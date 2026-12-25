import type { Metadata } from "next";
import { Chart } from "@/components/chart";
import { CompareForm } from "@/components/compare-form";
import { InstrumentHead } from "@/components/instrument-head";
import { Streamed } from "@/components/skeleton";
import { displaySymbol } from "@/lib/format";
import { isRange, MAX_COMPARE, STYLES, type ChartStyle } from "@/lib/ranges";
import { loadChart } from "@/lib/services/chart";
import { loadInstrument } from "@/lib/services/instrument-page";
import { instrumentsBySymbol } from "@/lib/services/instruments";
import { requireUser } from "@/lib/session";

type Props = { params: Promise<{ symbol: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${decodeURIComponent((await params).symbol).toUpperCase().replace(/-USD$/, "")} chart` };
}

export default function ChartPage(props: Props) {
  return <Streamed><ChartScreen {...props} /></Streamed>;
}

async function ChartScreen({ params, searchParams }: Props) {
  const [{ symbol }, query, user] = await Promise.all([params, searchParams, requireUser()]);
  const { instrument, quote, watching } = await loadInstrument(symbol, user.id);
  const get = (k: string) => (typeof query[k] === "string" ? (query[k] as string) : "");
  const range = isRange(get("range").toUpperCase()) ? (get("range").toUpperCase() as "1Y") : "1Y";
  const style = (STYLES as readonly string[]).includes(get("style")) ? (get("style") as ChartStyle) : "line";
  const vs = (await instrumentsBySymbol([...new Set(get("vs").split(",").filter(Boolean))].slice(0, MAX_COMPARE))).filter((i) => i.id !== instrument.id);
  const chart = await loadChart([instrument, ...vs], range);

  return (
    <div className="space-y-3 max-md:space-y-2">
      <InstrumentHead instrument={instrument} quote={quote} view="chart" watching={watching} />
      <section className="panel" aria-label="Price chart">
        <Chart
          key={`${instrument.symbol}|${vs.map((v) => v.symbol)}|${range}|${style}|${get("avg")}`}
          initial={chart} quote={quote} style={style} average={get("avg") === "1"} height={480} primary
        />
      </section>
      <CompareForm symbol={instrument.symbol} label={displaySymbol(instrument.symbol, instrument.assetClass)} current={vs.map((v) => displaySymbol(v.symbol, v.assetClass))} />
    </div>
  );
}

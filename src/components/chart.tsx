"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { claimKeys } from "@/lib/client/desk-bus";
import { useQuote } from "@/lib/client/quote-store";
import { direction, displaySymbol, fmtCompact, fmtDate, fmtDay, fmtDayEt, fmtPct, fmtPrice, fmtTime, priceDigits } from "@/lib/format";
import { RANGES, STYLES, type ChartStyle, type RangeKey } from "@/lib/ranges";
import type { Candle, ChartData } from "@/lib/services/chart";
import type { QuoteView } from "@/lib/services/quotes";
import { Empty, Sim } from "./bits";

const RIGHT = 62;
const NAMES = 56;
const TOP = 12;
const AXIS = 24;
const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"];

interface Props {
  initial: ChartData;
  quote: QuoteView | null;
  style?: ChartStyle;
  average?: boolean;
  height: number;
  /** Fills more of the window and takes the arrow keys. Used on the chart screen. */
  primary?: boolean;
}

export function Chart({ initial, quote, style: firstStyle = "line", average: firstAverage = false, height, primary = false }: Props) {
  const [data, setData] = useState(initial);
  const [range, setRange] = useState<RangeKey>(initial.range);
  const [style, setStyle] = useState<ChartStyle>(firstStyle);
  const [average, setAverage] = useState(firstAverage);
  const [symbols, setSymbols] = useState(() => initial.series.map((s) => s.symbol));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Visible slice of bars, or null for all. */
  const [zoom, setZoom] = useState<[number, number] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const request = useRef(0);

  const main = data.series[0];
  const live = useQuote(main.symbol, quote);
  const comparing = data.series.length > 1;
  const closeOnly = main.assetClass === "FX";
  const shownStyle: ChartStyle = style === "candles" && (comparing || closeOnly) ? "line" : style;

  const load = useCallback(async (nextRange: RangeKey, nextSymbols: string[], quiet = false) => {
    const id = ++request.current;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`/api/bars?range=${nextRange}&symbols=${encodeURIComponent(nextSymbols.join(","))}`);
      const body = await res.json();
      if (id !== request.current) return;
      if (!res.ok) throw new Error(body.error);
      setData(body);
      setError(null);
      if (!quiet) {
        setZoom(null);
        setCursor(null);
      }
    } catch (e) {
      if (id === request.current && !quiet) setError(e instanceof Error && e.message ? e.message : "The chart could not be loaded.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  /** Keeps the address in step, so a chart can be bookmarked or shared as it stands. */
  const remember = useCallback((patch: Record<string, string | null>) => {
    if (!primary) return;
    const q = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(patch)) if (v) q.set(k, v); else q.delete(k);
    const s = q.toString();
    window.history.replaceState(null, "", s ? `?${s}` : location.pathname);
  }, [primary]);

  const pickRange = useCallback((r: RangeKey) => {
    setRange(r);
    remember({ range: r });
    void load(r, symbols);
  }, [load, remember, symbols]);

  const pickStyle = (s: ChartStyle) => {
    setStyle(s);
    remember({ style: s === "line" ? null : s });
  };

  const dropSymbol = (symbol: string) => {
    const next = symbols.filter((s) => s !== symbol);
    setSymbols(next);
    remember({ vs: next.slice(1).join(",") || null });
    void load(range, next);
  };

  // Intraday charts grow while you watch.
  useEffect(() => {
    if (range !== "1D" && range !== "5D") return;
    const t = setInterval(() => !document.hidden && void load(range, symbols, true), 60_000);
    return () => clearInterval(t);
  }, [range, symbols, load]);

  /** The newest bar follows the live price between reloads. */
  const candles = useMemo<Candle[]>(() => {
    const bars = main.candles;
    const last = bars[bars.length - 1];
    if (!last || !live || live.source !== main.source || comparing) return bars;
    const asOf = Date.parse(live.asOf);
    const spanMs = { M5: 300_000, M15: 900_000, D1: 86_400_000, W1: 7 * 86_400_000 }[data.interval];
    if (asOf < last[0] || asOf >= last[0] + spanMs) return bars;
    const p = live.price;
    return [...bars.slice(0, -1), [last[0], last[1], Math.max(last[2], p), Math.min(last[3], p), p, last[5]]];
  }, [main, live, comparing, data.interval]);

  const [from, to] = zoom ?? [0, candles.length - 1];
  const visible = useMemo(() => candles.slice(from, to + 1), [candles, from, to]);

  useEffect(() => {
    const n = candles.length;
    return claimKeys((e) => {
      const digit = Number(e.key);
      if (digit >= 1 && digit <= RANGES.length && e.key.length === 1) return pickRange(RANGES[digit - 1]), true;
      if (!primary || n < 2 || shownStyle === "table") return false;
      switch (e.key) {
        case "ArrowLeft": case "ArrowRight": {
          const step = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1);
          const at = Math.min(n - 1, Math.max(0, (cursor ?? to) + (cursor === null ? 0 : step)));
          setCursor(at);
          if (zoom && (at < from || at > to)) setZoom(at < from ? [at, at + (to - from)] : [at - (to - from), at]);
          return true;
        }
        case "ArrowUp": case "ArrowDown": {
          const width = to - from + 1;
          const next = Math.round(width * (e.key === "ArrowUp" ? 0.7 : 1 / 0.7));
          if (next >= n) return setZoom(null), true;
          const size = Math.max(12, next);
          const anchor = cursor ?? to;
          const ratio = (anchor - from) / Math.max(1, width - 1);
          const start = Math.min(n - size, Math.max(0, Math.round(anchor - ratio * (size - 1))));
          return setZoom([start, start + size - 1]), true;
        }
        case "Escape":
          if (cursor === null && !zoom) return false;
          setCursor(null);
          setZoom(null);
          return true;
      }
      return false;
    });
  }, [candles.length, cursor, zoom, from, to, primary, pickRange, shownStyle]);

  const time = (t: number) =>
    data.interval === "D1" ? fmtDate(t) : data.interval === "W1" ? `Week of ${fmtDate(t)}` : `${fmtDayEt(t)}, ${fmtTime(t)} ET`;

  /** Other series read at the main series' times, since calendars differ. */
  const others = useMemo(() => data.series.slice(1).map((s) => {
    let k = -1;
    return candles.map(([t]) => {
      while (k + 1 < s.candles.length && s.candles[k + 1][0] <= t) k++;
      return k >= 0 ? s.candles[k][4] : null;
    });
  }), [data.series, candles]);

  const lines = useMemo(() => {
    if (!comparing) return [];
    return [candles.map((c) => c[4] as number | null), ...others].map((values) => {
      const base = values.slice(from, to + 1).find((v) => v !== null) ?? null;
      return values.map((v) => (v !== null && base ? (v / base - 1) * 100 : null));
    });
  }, [comparing, candles, others, from, to]);

  const at = cursor !== null && cursor < candles.length ? cursor : to;
  const bar = candles[at];
  const digits = priceDigits(bar?.[4] ?? 100);
  /** Some of these prices are real and some are not, so each needs its own mark. */
  const mixed = new Set(data.series.map((s) => s.source)).size > 1;
  const canAverage = !comparing && data.sma50.length > 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-rule px-1">
        <div role="group" aria-label="Range" className="flex overflow-x-auto">
          {RANGES.map((r) => (
            <button key={r} type="button" className="tab num" aria-pressed={range === r} onClick={() => pickRange(r)}>{r}</button>
          ))}
        </div>
        <div className="flex">
          <div role="group" aria-label="Style" className="flex">
            {STYLES.map((s) => (
              <button key={s} type="button" className="tab capitalize" aria-pressed={shownStyle === s} disabled={s === "candles" && (comparing || closeOnly)} onClick={() => pickStyle(s)}
                title={s === "candles" && comparing ? "Candles show one instrument at a time" : s === "candles" && closeOnly ? "Reference rates have one price a day" : undefined}>
                <span className={s === "candles" && (comparing || closeOnly) ? "opacity-45" : ""}>{s}</span>
              </button>
            ))}
          </div>
          <button type="button" className="tab" aria-pressed={average && canAverage} disabled={!canAverage}
            onClick={() => { setAverage(!average); remember({ avg: average ? null : "1" }); }}>
            <span className={canAverage ? "" : "opacity-45"}>Averages</span>
          </button>
        </div>
      </div>

      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-xs" aria-live={cursor !== null ? "polite" : "off"}>
        {bar && <span className="font-semibold">{time(bar[0])}</span>}
        {bar && !comparing && (
          closeOnly ? <Reading label="Rate" value={fmtPrice(bar[4], digits)} /> : (
            <>
              <Reading label="Open" value={fmtPrice(bar[1], digits)} />
              <Reading label="High" value={fmtPrice(bar[2], digits)} />
              <Reading label="Low" value={fmtPrice(bar[3], digits)} />
              <Reading label="Close" value={fmtPrice(bar[4], digits)} />
              <Reading label="Vol" value={fmtCompact(bar[5])} />
            </>
          )
        )}
        {bar && !comparing && at > 0 && (
          <span className={`num ${direction((bar[4] / candles[at - 1][4] - 1) * 100)}`}>{fmtPct((bar[4] / candles[at - 1][4] - 1) * 100)}</span>
        )}
        {average && canAverage && (
          <>
            <LineKey color="var(--avg1)" label="50-day" value={fmtPrice(data.sma50[at], digits)} />
            <LineKey color="var(--avg2)" label="200-day" value={fmtPrice(data.sma200[at], digits)} />
          </>
        )}
        {comparing && data.series.map((s, i) => (
          <span key={s.symbol} className="inline-flex items-center gap-1.5">
            <LineKey color={SERIES[i]} label={displaySymbol(s.symbol, s.assetClass)} value={fmtPct(lines[i]?.[at])} />
            {mixed && <Sim source={s.source} />}
            {i > 0 && <button type="button" className="px-1 text-quiet hover:text-ink" aria-label={`Remove ${s.symbol} from the chart`} onClick={() => dropSymbol(s.symbol)}>×</button>}
          </span>
        ))}
        {!mixed && <Sim source={main.source} />}
        {loading && <span className="text-quiet">Loading {range}…</span>}
      </div>

      <div className={`transition-opacity ${loading ? "opacity-50" : ""}`}>
        {error ? (
          <Empty title="This chart did not load">{error} <button type="button" className="link" onClick={() => load(range, symbols)}>Try again</button></Empty>
        ) : visible.length < 2 ? (
          <div className="grid h-64 place-items-center">
            <Empty title="Nothing to draw for this range">{main.note ?? "Choose a longer range."}</Empty>
          </div>
        ) : shownStyle === "table" ? (
          <BarTable candles={candles} time={time} digits={digits} closeOnly={closeOnly} height={height}
            columns={comparing ? data.series.map((s, i) => ({ name: displaySymbol(s.symbol, s.assetClass), values: i === 0 ? candles.map((c) => c[4]) : others[i - 1] })) : null} />
        ) : (
          <Plot
            candles={candles} from={from} to={to} interval={data.interval} style={shownStyle} lines={lines}
            names={comparing ? data.series.map((s) => displaySymbol(s.symbol, s.assetClass)) : []}
            averages={average && canAverage ? [data.sma50, data.sma200] : []}
            cursor={cursor} onCursor={setCursor} height={height} showVolume={!closeOnly && !comparing} time={time}
            label={`${displaySymbol(main.symbol, main.assetClass)}${comparing ? ` against ${data.series.slice(1).map((s) => s.symbol).join(", ")}` : ""}, ${range}. ${fmtPct((visible[visible.length - 1][4] / visible[0][4] - 1) * 100)} over the period shown.`}
          />
        )}
      </div>
      {main.note && visible.length >= 2 && <p className="border-t border-rule px-3 py-2 text-xs text-quiet">{main.note} Showing what is stored.</p>}
    </div>
  );
}

const Reading = ({ label, value }: { label: string; value: string }) => (
  <span className="num"><span className="text-quiet">{label}</span> <span className="font-semibold">{value}</span></span>
);

const LineKey = ({ color, label, value }: { color: string; label: string; value: string }) => (
  <span className="num inline-flex items-center gap-1.5">
    <svg width="14" height="4" aria-hidden="true"><line x1="0" x2="14" y1="2" y2="2" stroke={color} strokeWidth="3" /></svg>
    <span className="font-semibold">{value}</span> <span className="text-quiet">{label}</span>
  </span>
);

interface PlotProps {
  candles: Candle[];
  from: number;
  to: number;
  interval: ChartData["interval"];
  style: ChartStyle;
  /** Percent change per series; empty when showing one instrument in price terms. */
  lines: (number | null)[][];
  /** One per line, written where the line ends. */
  names: string[];
  averages: (number | null)[][];
  cursor: number | null;
  onCursor: (i: number | null) => void;
  height: number;
  showVolume: boolean;
  time: (t: number) => string;
  label: string;
}

function niceTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) ticks.push(+v.toPrecision(10));
  return ticks;
}

/** Labels fall on natural boundaries: hours, days, weeks, months or years. */
function timeTicks(candles: Candle[], from: number, to: number, interval: ChartData["interval"], minGap: number, x: (i: number) => number) {
  const n = to - from + 1;
  const mode = interval === "M5" || (interval === "M15" && n <= 60) ? "hour" : interval === "M15" ? "day" : interval === "D1" && n <= 75 ? "week" : interval === "D1" || n <= 80 ? "month" : "year";
  const key = (t: number) => {
    const d = new Date(t);
    switch (mode) {
      case "hour": return fmtTime(t).slice(0, 2);
      case "day": return fmtDayEt(t);
      case "week": return String(Math.floor((t / 86_400_000 + 3) / 7));
      case "month": return `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
      case "year": return String(d.getUTCFullYear());
    }
  };
  const text = (t: number) => {
    const d = new Date(t);
    switch (mode) {
      case "hour": return fmtTime(t);
      case "day": return fmtDayEt(t);
      case "week": return fmtDay(t);
      case "month": return d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : fmtDay(t).split(" ")[1];
      case "year": return String(d.getUTCFullYear());
    }
  };
  const out: { x: number; text: string }[] = [];
  for (let i = Math.max(1, from + 1); i <= to; i++) {
    if (key(candles[i][0]) === key(candles[i - 1][0])) continue;
    if (out.length && x(i) - out[out.length - 1].x < minGap) continue;
    out.push({ x: x(i), text: text(candles[i][0]) });
  }
  return out;
}

function Plot({ candles, from, to, interval, style, lines, names, averages, cursor, onCursor, height: full, showVolume, time, label }: PlotProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const watcher = new ResizeObserver(() => setWidth(el.clientWidth));
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  // Tall charts on a narrow phone exaggerate every move.
  const height = width ? Math.min(full, Math.max(280, Math.round(width * 0.9))) : full;
  const n = to - from + 1;
  // Comparisons keep a column free for each line's name.
  const gutter = lines.length ? NAMES : 0;
  const plotW = Math.max(10, width - RIGHT - gutter);
  const step = plotW / n;
  const x = useCallback((i: number) => (i - from + 0.5) * step, [from, step]);
  const volumeH = showVolume ? Math.round(height * 0.15) : 0;
  const plotH = height - AXIS - volumeH - TOP - (volumeH ? 8 : 0);
  const percent = lines.length > 0;

  const drawn = useMemo(() => {
    if (!width) return null;
    const shown = candles.slice(from, to + 1);
    const values = percent
      ? lines.flatMap((l) => l.slice(from, to + 1)).filter((v): v is number => v !== null)
      : [
          ...shown.flatMap((c) => (style === "candles" ? [c[2], c[3]] : [c[4]])),
          ...averages.flatMap((a) => a.slice(from, to + 1)).filter((v): v is number => v !== null),
        ];
    let min = Math.min(...values);
    let max = Math.max(...values);
    const pad = (max - min || Math.abs(max) * 0.01 || 1) * 0.06;
    min -= pad;
    max += pad;
    const y = (v: number) => TOP + (1 - (v - min) / (max - min)) * plotH;

    const path = (series: (number | null)[]) => {
      let d = "";
      let pen = false;
      for (let i = from; i <= to; i++) {
        const v = series[i];
        if (v === null || v === undefined) {
          pen = false;
          continue;
        }
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        pen = true;
      }
      return d;
    };

    const closes = candles.map((c) => c[4]);
    const candlePaths = { upBody: "", upWick: "", downBody: "", downWick: "" };
    if (style === "candles") {
      const w = Math.max(1, Math.min(14, step * 0.66));
      for (let i = from; i <= to; i++) {
        const [, o, h, l, c] = candles[i];
        const cx = Math.round(x(i)) + 0.5;
        const top = y(Math.max(o, c));
        const bottom = Math.max(top + 1, y(Math.min(o, c)));
        const body = `M${(cx - w / 2).toFixed(1)} ${top.toFixed(1)}h${w.toFixed(1)}V${bottom.toFixed(1)}h${(-w).toFixed(1)}z`;
        const wick = `M${cx} ${y(h).toFixed(1)}V${top.toFixed(1)}M${cx} ${bottom.toFixed(1)}V${y(l).toFixed(1)}`;
        if (c >= o) {
          candlePaths.upBody += body;
          candlePaths.upWick += wick;
        } else {
          candlePaths.downBody += body;
          candlePaths.downWick += wick;
        }
      }
    }

    let volume = "";
    if (volumeH) {
      const most = Math.max(...shown.map((c) => c[5])) || 1;
      const w = Math.max(0.8, Math.min(14, step * 0.66));
      const floor = TOP + plotH + 8 + volumeH;
      for (let i = from; i <= to; i++) {
        const h = Math.max(0.5, (candles[i][5] / most) * volumeH);
        volume += `M${(x(i) - w / 2).toFixed(1)} ${floor}v${(-h).toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}z`;
      }
    }
    return {
      y, volume, candlePaths,
      ticks: niceTicks(min, max, Math.max(3, Math.round(plotH / 56))),
      line: percent ? "" : path(closes),
      lines: lines.map(path),
      averages: averages.map(path),
    };
  }, [candles, from, to, width, lines, averages, style, plotH, step, x, percent, volumeH]);

  const last = candles[to];
  const digits = priceDigits(last[4]);
  const bottom = TOP + plotH;

  const point = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onCursor(Math.min(to, Math.max(from, from + Math.floor((e.clientX - rect.left) / step))));
  };

  return (
    <div ref={box} style={{ height }} className="relative touch-pan-y select-none" onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => e.pointerType === "mouse" && onCursor(null)}>
      {drawn && (
        <svg width={width} height={height} role="img" aria-label={label} className="block text-[11px]">
          {drawn.ticks.map((v) => (
            <g key={v}>
              <line x1="0" x2={plotW} y1={drawn.y(v)} y2={drawn.y(v)} stroke="var(--rule)" strokeWidth={percent && v === 0 ? 1.5 : 1} />
              <text x={plotW + gutter + 8} y={drawn.y(v) + 4} fill="var(--quiet)" className="num">{percent ? fmtPct(v, Math.abs(drawn.ticks[1] - drawn.ticks[0]) < 1 ? 1 : 0) : fmtPrice(v, digits)}</text>
            </g>
          ))}
          {timeTicks(candles, from, to, interval, 66, x).map((t) => (
            <g key={`${t.x}${t.text}`}>
              <line x1={t.x} x2={t.x} y1={height - AXIS} y2={height - AXIS + 5} stroke="var(--rule-strong)" />
              {t.x > 18 && t.x < plotW - 14 && <text x={t.x} y={height - 6} textAnchor="middle" fill="var(--quiet)" className="num">{t.text}</text>}
            </g>
          ))}
          <line x1="0" x2={plotW} y1={height - AXIS} y2={height - AXIS} stroke="var(--rule-strong)" />

          {drawn.volume && <path d={drawn.volume} fill="var(--rule-strong)" opacity="0.7" />}

          {style === "candles" ? (
            <>
              {/* Rising bars are hollow and falling bars solid, so direction survives without colour. */}
              <path d={drawn.candlePaths.upWick} stroke="var(--up)" fill="none" />
              <path d={drawn.candlePaths.downWick} stroke="var(--down)" fill="none" />
              <path d={drawn.candlePaths.upBody} stroke="var(--up)" fill={step > 5 ? "var(--plate)" : "var(--up)"} />
              <path d={drawn.candlePaths.downBody} stroke="var(--down)" fill="var(--down)" />
            </>
          ) : (
            !percent && (
              <>
                <path d={`${drawn.line}L${x(to).toFixed(1)} ${bottom}L${x(from).toFixed(1)} ${bottom}z`} fill="var(--s1)" opacity="0.1" />
                <path d={drawn.line} fill="none" stroke="var(--s1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              </>
            )
          )}
          {drawn.averages.map((d, i) => <path key={i} d={d} fill="none" stroke={i ? "var(--avg2)" : "var(--avg1)"} strokeWidth="1.5" strokeLinejoin="round" />)}
          {[...drawn.lines].map((d, i) => ({ d, i })).reverse().map(({ d, i }) => (
            <path key={i} d={d} fill="none" stroke={SERIES[i]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}

          {percent && spread(lines.map((l, i) => ({ name: names[i], y: l[to] === null ? null : drawn.y(l[to]) })), 14).map((l) => (
            <text key={l.name} x={plotW + 5} y={clamp(l.y + 4, 12, bottom)} fill="var(--ink)" className="font-semibold">{l.name}</text>
          ))}

          {!percent && to === candles.length - 1 && (
            <g>
              <line x1="0" x2={plotW} y1={drawn.y(last[4])} y2={drawn.y(last[4])} stroke="var(--index)" strokeDasharray="2 4" />
              <Tag y={clamp(drawn.y(last[4]), TOP, bottom)} x={plotW} text={fmtPrice(last[4], digits)} />
            </g>
          )}

          {cursor !== null && cursor >= from && cursor <= to && (
            <g pointerEvents="none">
              <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={height - AXIS} stroke="var(--ink)" strokeWidth="1" />
              {(percent ? lines.map((l) => l[cursor]) : [candles[cursor][4]]).map((v, i) =>
                v === null ? null : <circle key={i} cx={x(cursor)} cy={drawn.y(v)} r="4.5" fill={percent ? SERIES[i] : "var(--s1)"} stroke="var(--plate)" strokeWidth="2" />,
              )}
              <TimeTag x={x(cursor)} max={plotW} y={height - AXIS} text={time(candles[cursor][0])} />
            </g>
          )}
        </svg>
      )}
    </div>
  );
}

/** Keeps labels at least `gap` apart, moving the lower ones down. */
function spread(items: { name: string; y: number | null }[], gap: number): { name: string; y: number }[] {
  const out = items.filter((i): i is { name: string; y: number } => i.y !== null).sort((a, b) => a.y - b.y);
  for (let i = 1; i < out.length; i++) out[i] = { ...out[i], y: Math.max(out[i].y, out[i - 1].y + gap) };
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const Tag = ({ x, y, text }: { x: number; y: number; text: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={`M0 0l6-9h${RIGHT - 6}v18h${-(RIGHT - 6)}z`} fill="var(--index)" />
    <text x="8" y="4" fill="var(--on-index)" className="num font-semibold">{text}</text>
  </g>
);

function TimeTag({ x, max, y, text }: { x: number; max: number; y: number; text: string }) {
  const w = text.length * 5.8 + 14;
  const left = clamp(x - w / 2, 0, Math.max(0, max - w));
  return (
    <g>
      <rect x={left} y={y + 1} width={w} height={AXIS - 3} fill="var(--ink)" />
      <text x={left + w / 2} y={y + 16} textAnchor="middle" fill="var(--bench)" className="num font-semibold">{text}</text>
    </g>
  );
}

function BarTable({ candles, columns, time, digits, closeOnly, height }: {
  candles: Candle[]; columns: { name: string; values: (number | null)[] }[] | null; time: (t: number) => string; digits: number; closeOnly: boolean; height: number;
}) {
  const order = candles.map((_, i) => i).reverse();
  return (
    <div className="overflow-auto border-t border-rule" style={{ height }} tabIndex={0} role="region" aria-label="Prices as a table">
      <table className="sheet">
        <thead className="sticky top-0 bg-plate">
          <tr>
            <th>Date</th>
            {columns ? columns.map((c) => <th key={c.name}>{c.name}</th>) : closeOnly ? <th>Rate</th> : <><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Volume</th></>}
            {!columns && <th>Change</th>}
          </tr>
        </thead>
        <tbody className="num">
          {order.map((i) => {
            const c = candles[i];
            const change = i ? (c[4] / candles[i - 1][4] - 1) * 100 : null;
            return (
              <tr key={c[0]}>
                <td>{time(c[0])}</td>
                {columns
                  ? columns.map((col) => <td key={col.name}>{fmtPrice(col.values[i])}</td>)
                  : (closeOnly ? [c[4]] : [c[1], c[2], c[3], c[4]]).map((v, k) => <td key={k}>{fmtPrice(v, digits)}</td>)}
                {!columns && !closeOnly && <td>{fmtCompact(c[5])}</td>}
                {!columns && <td className={direction(change)}>{fmtPct(change)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

import type { ReactNode } from "react";
import { fmtPrice } from "@/lib/format";

export function Sim({ source }: { source: string | null | undefined }) {
  return source === "sim" ? <span className="sim" title="Simulated: not a real price or event">SIM</span> : null;
}

export function Panel({ title, aside, children, className = "", id }: { title: string; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={`panel ${className}`} aria-labelledby={id ?? undefined}>
      <div className="panel-head">
        <h2 id={id} className="panel-title">{title}</h2>
        {aside && <div className="text-xs text-quiet">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export const Key = ({ children }: { children: ReactNode }) => <kbd className="key font-sans">{children}</kbd>;

/** A bare trend line. Coloured by the direction of the whole span. */
export function Spark({ points, width = 88, height = 24, className = "" }: { points: number[]; width?: number; height?: number; className?: string }) {
  if (points.length < 2) return <span className={className} style={{ width, height }} />;
  const min = Math.min(...points);
  const span = Math.max(...points) - min || 1;
  const x = (i: number) => 1.5 + (i / (points.length - 1)) * (width - 5);
  const y = (v: number) => 2.5 + (1 - (v - min) / span) * (height - 5);
  const up = points[points.length - 1] >= points[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden="true">
      <polyline
        points={points.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
        fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"
      />
      <circle cx={x(points.length - 1)} cy={y(points[points.length - 1])} r="2" fill={up ? "var(--up)" : "var(--down)"} />
    </svg>
  );
}

/**
 * Where a price sits between two others, drawn as an engraved scale with the index mark
 * on the reading. Used for the day's range and the 52-week range.
 */
export function Gauge({ label, low, high, value, digits }: { label: string; low: number | null; high: number | null; value: number | null; digits?: number }) {
  const ok = low !== null && high !== null && value !== null && high > low;
  const at = ok ? Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-quiet">{label}</span>
        {ok ? <span className="num text-quiet">{Math.round(at)}% of range</span> : <span className="text-quiet">Not available</span>}
      </div>
      <div className="relative h-[18px]" role="img" aria-label={ok ? `${label}: ${fmtPrice(value, digits)}, between ${fmtPrice(low, digits)} and ${fmtPrice(high, digits)}` : `${label} not available`}>
        <svg className="absolute inset-0 size-full" preserveAspectRatio="none" viewBox="0 0 100 18" aria-hidden="true">
          {Array.from({ length: 41 }, (_, i) => (
            <line key={i} x1={i * 2.5} x2={i * 2.5} y1="18" y2={i % 10 === 0 ? 7 : i % 5 === 0 ? 10 : 13} stroke="var(--rule-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2="100" y1="17.5" y2="17.5" stroke="var(--rule-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        {ok && (
          <svg className="absolute top-0 h-[18px] w-[11px] -translate-x-1/2" style={{ left: `${at}%` }} viewBox="0 0 11 18" aria-hidden="true">
            <path d="M0 0h11L6.5 6v12h-2V6z" fill="var(--index)" />
          </svg>
        )}
      </div>
      <div className="num mt-0.5 flex justify-between text-xs">
        <span>{fmtPrice(low, digits)}</span>
        <span>{fmtPrice(high, digits)}</span>
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-quiet">{children}</div>}
    </div>
  );
}

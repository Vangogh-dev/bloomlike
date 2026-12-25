import type { ReactNode } from "react";
import { Wordmark } from "@/components/logo";

export default function EntryLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_28rem]">
      <section className="flex flex-col justify-between gap-10 px-6 py-6 md:px-12 md:py-10">
        <Wordmark />
        <div className="max-w-2xl">
          <h1 className="wide text-balance text-3xl font-bold leading-[1.12] md:text-5xl">Read between the ticks.</h1>
          <p className="mt-4 max-w-lg text-pretty text-lg leading-snug">
            Vernier is a market terminal you drive from the keyboard. Type a ticker or a filter, and it tells you what Enter will do before you press it.
          </p>
          <ul className="mt-6 hidden space-y-1 font-mono text-base md:block">
            {[["NVDA", "a quote"], ["AAPL chart 1y vs MSFT", "a comparison"], ["screen pe<15 yield>3", "a shortlist"]].map(([c, what]) => (
              <li key={c}>{c} <span className="font-sans text-quiet">{what}</span></li>
            ))}
          </ul>
        </div>
        <VernierScale />
      </section>
      <section className="flex items-center border-rule bg-plate px-6 py-10 max-lg:border-t md:px-12 lg:border-l">
        <div className="w-full max-w-sm">{children}</div>
      </section>
    </main>
  );
}

/** A real vernier: nine main divisions against ten on the slide, so one pair of ticks agrees. */
function VernierScale() {
  const main = 14;
  const slide = main * 0.9;
  const match = 6;
  const start = 20 * main - match * slide;
  return (
    <svg viewBox="0 0 700 92" className="hidden w-full max-w-3xl md:block" aria-hidden="true">
      <path d="M0 45.5h700" stroke="var(--rule-strong)" />
      {Array.from({ length: 51 }, (_, i) => (
        <path key={i} d={`M${i * main + 0.5} 45V${i % 10 === 0 ? 14 : i % 5 === 0 ? 22 : 30}`} stroke="var(--ink)" strokeWidth={i === 20 ? 0 : 1} />
      ))}
      {[0, 10, 20, 30, 40].map((i) => <text key={i} x={i * main + 5} y="13" fontSize="11" fill="var(--quiet)" className="num">{i / 10}</text>)}
      {Array.from({ length: 11 }, (_, i) => (
        <path key={i} d={`M${start + i * slide} 46V${i % 5 === 0 ? 74 : 64}`} stroke="var(--ink)" strokeWidth={i === match ? 0 : 1} />
      ))}
      {[0, 5, 10].map((i) => <text key={i} x={start + i * slide - 3} y="88" fontSize="11" fill="var(--quiet)" className="num">{i}</text>)}
      <path d={`M${20 * main} 8V80`} stroke="var(--index)" strokeWidth="2.5" />
    </svg>
  );
}

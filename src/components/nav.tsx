"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { marketStatus } from "@/lib/market/clock";
import { displaySymbol, fmtDayEt, fmtTime } from "@/lib/format";

const ITEMS = [
  { href: "/market", label: "Market" },
  { href: "/watch", label: "Watch" },
  { href: "/screen", label: "Screen" },
  { href: "/news", label: "News" },
  { href: "/usage", label: "Usage" },
  { href: "/help", label: "Help" },
];

/** Ticker in the address bar, tidied for display. */
function pageSymbol(path: string): { href: string; label: string } | null {
  const m = /^\/i\/([^/]+)/.exec(path);
  if (!m) return null;
  const s = decodeURIComponent(m[1]);
  return { href: `/i/${m[1]}`, label: displaySymbol(s, s.endsWith("-USD") ? "CRYPTO" : /^[A-Z]{6}$/.test(s) ? "FX" : "STOCK") };
}

/** Navigation as a ruled scale: the index mark slides to the screen you are on. */
export function ScaleNav() {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  const [mark, setMark] = useState<number | null>(null);
  const symbol = pageSymbol(path);
  const items = symbol ? [...ITEMS, symbol] : ITEMS;

  useLayoutEffect(() => {
    const place = () => {
      const active = nav.current?.querySelector<HTMLElement>("[aria-current='page']");
      setMark(active ? active.offsetLeft + active.offsetWidth / 2 : null);
    };
    place();
    window.addEventListener("resize", place);
    // Widths change once the web font arrives.
    void document.fonts?.ready.then(place);
    return () => window.removeEventListener("resize", place);
  }, [path]);

  return (
    <nav ref={nav} aria-label="Screens" className="relative flex h-9 items-start">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={path === item.href || path.startsWith(`${item.href}/`) ? "page" : undefined}
          className="px-3 pt-1 font-medium text-quiet hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
        >
          {item.label}
        </Link>
      ))}
      {mark !== null && (
        <svg className="slide absolute bottom-0 left-0 h-[13px] w-[13px]" style={{ transform: `translateX(${mark - 6.5}px)` }} viewBox="0 0 13 13" aria-hidden="true">
          <path d="M0 0h13L7.5 6v7h-2V6z" fill="var(--index)" />
        </svg>
      )}
    </nav>
  );
}

const TABS = [
  { href: "/market", label: "Market", icon: "M3 17h3V9H3zM8.5 17h3V4h-3zM14 17h3v-6h-3z" },
  { href: "/watch", label: "Watch", icon: "M3 5h14M3 10h14M3 15h9" },
  { href: "/screen", label: "Screen", icon: "M3 4h14l-5.5 6.5V16l-3 1.5v-7z" },
  { href: "/news", label: "News", icon: "M4 3h12v14H4zM7 7h6M7 10h6M7 13h4" },
  { href: "/help", label: "Help", icon: "M7 7.5a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8M10 15v.5" },
];

/** Thumb-reach navigation for phones. */
export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Screens" className="fixed inset-x-0 bottom-0 z-40 border-t border-rule-strong bg-plate pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={path.startsWith(t.href) ? "page" : undefined}
              className="relative flex h-14 flex-col items-center justify-center gap-0.5 text-xs text-quiet aria-[current=page]:font-semibold aria-[current=page]:text-ink"
            >
              {path.startsWith(t.href) && <svg viewBox="0 0 13 7" className="absolute top-0 h-[7px] w-[13px]" aria-hidden="true"><path d="M0 0h13L6.5 7z" fill="var(--index)" /></svg>}
              <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d={t.icon} /></svg>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const span = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

/** New York time and what the exchange is doing. Drawn after mount, since it is always "now". */
export function MarketClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (!now) return <span className="h-5" />;
  const { state, session, next } = marketStatus(now);
  const until = next.open.getTime() - now.getTime();
  const text =
    state === "open"
      ? `US market open, closes in ${span(session.close.getTime() - now.getTime())}`
      : `US market closed, opens ${until < 20 * 3_600_000 ? `in ${span(until)}` : `${fmtDayEt(next.open)} ${fmtTime(next.open)}`}`;
  return (
    <span className="num flex items-center gap-2">
      <span className={`size-2 rounded-full ${state === "open" ? "bg-up" : "border border-rule-strong"}`} aria-hidden="true" />
      <span className="max-lg:hidden">{text}</span>
      <span className="font-semibold">{fmtTime(now)} ET</span>
    </span>
  );
}

const HINTS: [RegExp, [string, string][]][] = [
  [/^\/market/, [["↑ ↓", "move"], ["← →", "switch panel"], ["Enter", "open"], ["+", "watch"]]],
  [/^\/watch/, [["↑ ↓", "move"], ["Shift ↑ ↓", "reorder"], ["[ ]", "switch list"], ["-", "remove"], ["Enter", "open"]]],
  [/^\/screen/, [["↑ ↓", "move"], ["Enter", "open"], ["+", "watch"]]],
  [/^\/news/, [["↑ ↓", "move"], ["Enter", "open"]]],
  [/^\/i\/[^/]+\/chart/, [["← →", "read a bar"], ["↑ ↓", "zoom"], ["1 – 8", "range"], ["+", "watch"], ["Esc", "reset"]]],
  [/^\/i\/[^/]+\/news/, [["↑ ↓", "move"], ["Enter", "open"]]],
  [/^\/i\//, [["1 – 8", "range"], ["↑ ↓", "move"], ["+", "watch"], ["-", "unwatch"]]],
];

/** Which keys do something on this screen. */
export function KeyHints() {
  const path = usePathname();
  const hints = HINTS.find(([re]) => re.test(path))?.[1] ?? [];
  return (
    <div className="flex items-center gap-4 overflow-hidden text-xs text-quiet">
      {hints.map(([key, what]) => (
        <span key={key} className="flex items-center gap-1.5 whitespace-nowrap"><kbd className="key font-sans">{key}</kbd>{what}</span>
      ))}
      <span className="flex items-center gap-1.5 whitespace-nowrap"><kbd className="key font-sans">?</kbd>all keys</span>
    </div>
  );
}

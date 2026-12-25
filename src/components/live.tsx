"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useQuote } from "@/lib/client/quote-store";
import { direction, fmtCompact, fmtPct, fmtPrice, fmtSigned, priceDigits } from "@/lib/format";
import type { QuoteView } from "@/lib/services/quotes";

interface Props {
  symbol: string;
  initial: QuoteView | null;
  className?: string;
}

/** Wipes a colour behind the price when it moves, then lets it fade. */
function Ticking({ value, children, className = "" }: { value: number | undefined; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  useEffect(() => {
    const el = ref.current;
    const before = last.current;
    last.current = value;
    if (!el || value === undefined || before === undefined || value === before) return;
    el.classList.remove("tick-up", "tick-down");
    void el.offsetWidth;
    el.classList.add(value > before ? "tick-up" : "tick-down");
  }, [value]);
  return <span ref={ref} className={`num ${className}`}>{children}</span>;
}

export function LivePrice({ symbol, initial, className }: Props) {
  const q = useQuote(symbol, initial);
  return <Ticking value={q?.price} className={className}>{fmtPrice(q?.price)}</Ticking>;
}

export function LivePct({ symbol, initial, className = "" }: Props) {
  const q = useQuote(symbol, initial);
  return <span className={`num ${direction(q?.changePct)} ${className}`}>{fmtPct(q?.changePct)}</span>;
}

export function LiveChange({ symbol, initial, className = "" }: Props) {
  const q = useQuote(symbol, initial);
  return <span className={`num ${direction(q?.changePct)} ${className}`}>{fmtSigned(q?.change, priceDigits(q?.price ?? 100))}</span>;
}

export function LiveVolume({ symbol, initial, className }: Props) {
  const q = useQuote(symbol, initial);
  return <span className={`num ${className}`}>{fmtCompact(q?.volume)}</span>;
}

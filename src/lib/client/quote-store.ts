"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import type { QuoteView } from "@/lib/services/quotes";

/**
 * One poller for the whole page. Components say which symbols they show; the store asks
 * for all of them in a single request, and only while the tab is visible.
 */

const quotes = new Map<string, QuoteView>();
const listeners = new Map<string, Set<() => void>>();
const wanted = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight = false;
let lastPoll = 0;

function publish(symbol: string, q: QuoteView) {
  const old = quotes.get(symbol);
  if (old && old.price === q.price && old.asOf === q.asOf && old.stale === q.stale && old.source === q.source) return;
  quotes.set(symbol, q);
  listeners.get(symbol)?.forEach((fn) => fn());
}

function schedule(seconds: number) {
  clearTimeout(timer);
  timer = setTimeout(poll, seconds * 1000);
}

async function poll() {
  if (inFlight) return;
  if (!wanted.size || document.hidden) return schedule(5);
  inFlight = true;
  let next = 20;
  try {
    const res = await fetch(`/api/quotes?symbols=${encodeURIComponent([...wanted.keys()].join(","))}`);
    if (res.ok) {
      const body: { quotes: Record<string, QuoteView>; nextInSeconds: number } = await res.json();
      for (const [symbol, q] of Object.entries(body.quotes)) publish(symbol, q);
      next = body.nextInSeconds;
    }
  } catch {
    // Offline or restarting: keep what is on screen and try again later.
  } finally {
    inFlight = false;
    lastPoll = Date.now();
    schedule(next);
  }
}

function subscribe(symbol: string, fn: () => void) {
  const set = listeners.get(symbol) ?? new Set();
  listeners.set(symbol, set.add(fn));
  const isNew = !wanted.has(symbol);
  wanted.set(symbol, (wanted.get(symbol) ?? 0) + 1);
  // Gather a whole screen's worth of symbols before asking.
  if (isNew && !inFlight) schedule(Date.now() - lastPoll > 3000 ? 0.15 : 1.5);
  return () => {
    set.delete(fn);
    const left = (wanted.get(symbol) ?? 1) - 1;
    if (left > 0) wanted.set(symbol, left);
    else wanted.delete(symbol);
  };
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && wanted.size) schedule(0.1);
  });
}

/** Live versions of several quotes at once, for lists that sort themselves by price or change. */
export function useQuotes(initial: QuoteView[]): QuoteView[] {
  const key = initial.map((q) => q.symbol).join(",");
  const version = useSyncExternalStore(
    useCallback((fn) => {
      const stops = key.split(",").filter(Boolean).map((s) => subscribe(s, fn));
      return () => stops.forEach((stop) => stop());
    }, [key]),
    () => key.split(",").map((s) => quotes.get(s)?.price ?? "").join(","),
    () => "",
  );
  return useMemo(
    () => initial.map((q) => {
      const live = version ? quotes.get(q.symbol) : undefined;
      return live && live.asOf >= q.asOf ? live : q;
    }),
    [initial, version],
  );
}

/** The latest quote, starting from what the server rendered. */
export function useQuote(symbol: string, initial: QuoteView | null): QuoteView | null {
  const live = useSyncExternalStore(
    (fn) => subscribe(symbol, fn),
    () => quotes.get(symbol),
    () => undefined,
  );
  useEffect(() => {
    const known = quotes.get(symbol);
    if (initial && (!known || known.asOf < initial.asOf)) publish(symbol, initial);
  }, [symbol, initial]);
  // The server's copy can be newer than ours right after a navigation.
  return live && initial && live.asOf < initial.asOf ? initial : (live ?? initial);
}

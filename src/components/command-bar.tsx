"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { applyTheme, connectCommandBar } from "@/lib/client/desk-bus";
import { leaveDesk } from "@/lib/client/leave-desk";
import { useDeskKeys } from "@/lib/client/use-desk-keys";
import type { CommandResult } from "@/lib/services/commands";
import type { SuggestResult, Suggestion } from "@/lib/services/suggest";
import { Key } from "./bits";

type Notice = { ok: boolean; text: string; hint?: string };

export function CommandBar({ typeAnywhere }: { typeAnywhere: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SuggestResult>({ reading: null, suggestions: [] });
  const [chosen, setChosen] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [navigating, startTransition] = useTransition();
  const listId = useId();

  const close = useCallback(() => {
    setOpen(false);
    setChosen(-1);
    input.current?.blur();
  }, []);

  const run = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setBusy(true);
    setNotice(null);
    try {
      const screen = location.pathname === "/screen" ? (new URLSearchParams(location.search).get("q") ?? undefined) : undefined;
      const res = await fetch("/api/command", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: text, screen }),
      });
      if (res.status === 401) return router.push("/signin");
      const result: CommandResult & { error?: string } = await res.json();
      if (result.message || result.error) setNotice({ ok: Boolean(result.ok), text: result.message ?? result.error!, hint: result.hint });
      if (!result.ok) {
        setValue(text);
        setOpen(false);
        return;
      }
      setValue("");
      close();
      if (result.theme) applyTheme(result.theme);
      if (result.signout) return await leaveDesk();
      startTransition(() => {
        if (result.href) router.push(result.href);
        if (result.changed) router.refresh();
      });
    } catch {
      setNotice({ ok: false, text: "The desk did not answer. Check the connection and press Enter again." });
    } finally {
      setBusy(false);
    }
  }, [close, router]);

  const focus = useCallback((text: string) => {
    setNotice(null);
    setValue(text);
    setOpen(true);
    setChosen(-1);
    input.current?.focus();
  }, []);

  useEffect(() => connectCommandBar({ run, focus }), [run, focus]);
  useDeskKeys(typeAnywhere);

  // Fetch suggestions shortly after typing pauses; drop answers that arrive late.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const wait = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(value)}`, { signal: controller.signal });
        if (res.ok) {
          setData(await res.json());
          setChosen(-1);
        }
      } catch {
        // Aborted or offline: the raw text can still be run.
      }
    }, value ? 60 : 0);
    return () => {
      clearTimeout(wait);
      controller.abort();
    };
  }, [value, open]);

  // Good news fades on its own; problems stay until the next keystroke.
  useEffect(() => {
    if (!notice?.ok) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const choose = (s: Suggestion) => {
    if (s.run) return void run(s.fill);
    setValue(s.fill.replace(/([^\s:<>=])$/, "$1 "));
    setChosen(-1);
    input.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const { suggestions } = data;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (suggestions.length) setChosen((c) => (e.key === "ArrowDown" ? (c + 1) % suggestions.length : c <= 0 ? suggestions.length - 1 : c - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = suggestions[chosen];
      if (pick) choose(pick);
      else void run(value);
    } else if (e.key === "Tab" && !e.shiftKey && value && suggestions.length) {
      e.preventDefault();
      const pick = suggestions[Math.max(0, chosen)];
      setValue(pick.fill.replace(/([^\s:<>=])$/, "$1 "));
      setChosen(-1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (value) setValue("");
      else close();
    }
  };

  const showList = open && (data.suggestions.length > 0 || (value && data.reading));

  return (
    <div className="relative min-w-0 flex-1" role="search">
      <div className={`flex h-10 items-center gap-2 border bg-well px-3 max-md:h-11 ${open ? "border-index outline outline-1 outline-index" : "border-rule-strong"}`}>
        <svg viewBox="0 0 10 12" className="h-3 w-2.5 shrink-0" aria-hidden="true"><path d="M0 0l10 6-10 6z" fill="var(--index)" /></svg>
        <input
          ref={input}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setNotice(null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder="Ticker or command"
          className="h-full w-full min-w-0 bg-transparent font-mono text-[0.95rem] outline-none placeholder:text-quiet max-md:text-base"
          role="combobox"
          aria-label="Command bar"
          aria-expanded={Boolean(showList)}
          aria-controls={listId}
          aria-activedescendant={chosen >= 0 ? `${listId}-${chosen}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
        />
        {busy || navigating ? (
          <span className="shrink-0 text-xs text-quiet">Working…</span>
        ) : (
          !open && <span className="hidden shrink-0 items-center gap-1.5 text-xs text-quiet md:flex">{typeAnywhere ? "Just start typing" : <>Press <Key>/</Key></>}</span>
        )}
      </div>

      {showList && (
        <div className="absolute inset-x-0 top-full z-50 border border-t-0 border-index bg-plate shadow-[0_12px_28px_-12px_rgb(0_0_0/0.45)]" onMouseDown={(e) => e.preventDefault()}>
          {data.reading && value.trim() && (
            <div className={`flex items-baseline gap-2 border-b border-rule px-3 py-2 ${data.reading.ok ? "" : "text-quiet"}`} aria-live="polite">
              {data.reading.ok && <Key>Enter</Key>}
              <span className="min-w-0 truncate font-semibold">{data.reading.text}</span>
            </div>
          )}
          {!value.trim() && <div className="border-b border-rule px-3 py-1.5 text-xs text-quiet">Recent commands</div>}
          <ul id={listId} role="listbox" aria-label="Suggestions">
            {data.suggestions.map((s, i) => (
              <li
                key={`${s.kind}:${s.fill}:${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === chosen}
                onMouseEnter={() => setChosen(i)}
                onClick={() => choose(s)}
                className={`flex cursor-pointer items-baseline gap-3 px-3 py-1.5 max-md:py-2.5 ${i === chosen ? "bg-index-wash" : ""}`}
              >
                <span className={`shrink-0 truncate font-mono ${s.kind === "recent" ? "min-w-44 max-w-[60%]" : "min-w-24"}`}>{s.label}</span>
                <span className="min-w-0 truncate text-quiet">{s.detail}</span>
              </li>
            ))}
          </ul>
          <div className="hidden gap-4 border-t border-rule px-3 py-1.5 text-xs text-quiet md:flex">
            <span><Key>↑</Key> <Key>↓</Key> choose</span>
            <span><Key>Tab</Key> complete</span>
            <span><Key>Esc</Key> clear</span>
          </div>
        </div>
      )}

      <div role="status" className="contents">
        {notice && !showList && (
          <div className={`absolute inset-x-0 top-full z-50 flex flex-wrap items-baseline gap-x-3 gap-y-1 border border-t-0 bg-plate px-3 py-2 ${notice.ok ? "border-rule-strong" : "border-down"}`}>
            <span className={notice.ok ? "" : "font-semibold"}>{notice.text}</span>
            {notice.hint && (
              <button type="button" className="link font-mono" onClick={() => focus(notice.hint!)}>{notice.hint}</button>
            )}
            <button type="button" className="ml-auto text-xs text-quiet hover:text-ink" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}
      </div>
    </div>
  );
}

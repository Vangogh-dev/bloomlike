"use client";

import { useEffect } from "react";
import { focusCommand, offerKey, runCommand } from "./desk-bus";

const visible = (el: HTMLElement) => el.offsetParent !== null;
const lists = () => [...document.querySelectorAll<HTMLElement>("[data-list]")].filter((l) => visible(l) && l.querySelector("[data-nav]"));
const items = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>("[data-nav]")].filter(visible);

function go(el: HTMLElement | undefined): boolean {
  if (!el) return false;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest" });
  return true;
}

/** Up and down move inside a list, left and right move between lists. */
function moveInLists(key: string): boolean {
  const all = lists();
  if (!all.length) return false;
  const active = document.activeElement as HTMLElement | null;
  const list = active?.closest<HTMLElement>("[data-list]");
  if (!list || !active?.matches("[data-nav]")) return key === "ArrowLeft" ? false : go(items(all[0])[0]);
  const rows = items(list);
  const at = rows.indexOf(active);
  switch (key) {
    case "ArrowDown": return go(rows[Math.min(rows.length - 1, at + 1)]);
    case "ArrowUp": return go(rows[Math.max(0, at - 1)]);
    case "Home": return go(rows[0]);
    case "End": return go(rows[rows.length - 1]);
    case "ArrowRight": case "ArrowLeft": {
      const next = all[all.indexOf(list) + (key === "ArrowRight" ? 1 : -1)];
      return next ? go(items(next)[Math.min(at, items(next).length - 1)]) : true;
    }
  }
  return false;
}

/** The symbol in focus: the current row, or the instrument this page is about. */
function currentSymbol(): string | undefined {
  const row = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-symbol]");
  if (row) return row.dataset.symbol;
  return [...document.querySelectorAll<HTMLElement>("[data-page-symbol]")].find(visible)?.dataset.pageSymbol;
}

/**
 * The one global key handler. Letters start a command; everything else goes to the
 * screen first, then to list movement.
 */
export function useDeskKeys(typeAnywhere: boolean): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest?.("input, textarea, select, [contenteditable='true']")) return;

      const handled = (() => {
        if (offerKey(e)) return true;
        if (e.key === "/") return focusCommand(""), true;
        if (e.key === "?") return void runCommand("help"), true;
        if (/^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(e.key) && !e.shiftKey) return moveInLists(e.key);
        if (e.key === "+" || e.key === "-") {
          const symbol = currentSymbol();
          if (symbol) void runCommand(`watch ${e.key === "+" ? "add" : "remove"} ${symbol}`);
          return Boolean(symbol);
        }
        if (e.key === "Escape") return (document.activeElement as HTMLElement | null)?.blur(), true;
        if (typeAnywhere && /^[a-z$]$/i.test(e.key)) return focusCommand(e.key), true;
        return false;
      })();
      if (handled) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typeAnywhere]);
}

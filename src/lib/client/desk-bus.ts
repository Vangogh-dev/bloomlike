"use client";

/**
 * A few module-level hooks so any component can reach the command bar, and a screen can
 * claim keys, without threading props through every layout.
 */

type Run = (input: string) => Promise<void>;
type Focus = (text: string) => void;

let run: Run | null = null;
let focus: Focus | null = null;

export function connectCommandBar(handlers: { run: Run; focus: Focus }): () => void {
  run = handlers.run;
  focus = handlers.focus;
  return () => {
    if (run === handlers.run) run = null;
    if (focus === handlers.focus) focus = null;
  };
}

/** Runs a command exactly as if it had been typed. */
export const runCommand: Run = async (input) => run?.(input);
export const focusCommand: Focus = (text) => focus?.(text);

type KeyHandler = (e: KeyboardEvent) => boolean;
const stack: KeyHandler[] = [];

/** Gives a screen first refusal on arrow, digit and punctuation keys. Return true when handled. */
export function claimKeys(handler: KeyHandler): () => void {
  stack.push(handler);
  return () => void stack.splice(stack.indexOf(handler), 1);
}

export const offerKey = (e: KeyboardEvent): boolean => [...stack].reverse().some((h) => h(e));

export function applyTheme(theme: "SYSTEM" | "DAY" | "NIGHT"): void {
  const root = document.documentElement;
  if (theme === "SYSTEM") delete root.dataset.theme;
  else root.dataset.theme = theme.toLowerCase();
  try {
    if (theme === "SYSTEM") localStorage.removeItem("vernier-theme");
    else localStorage.setItem("vernier-theme", theme.toLowerCase());
  } catch {
    // Private browsing: the theme still applies until the page closes.
  }
}

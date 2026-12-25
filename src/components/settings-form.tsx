"use client";

import { useOptimistic, useTransition } from "react";
import { saveSettingsAction } from "@/app/(desk)/actions";
import { applyTheme } from "@/lib/client/desk-bus";

const THEMES = [["SYSTEM", "Follow the device"], ["DAY", "Day"], ["NIGHT", "Night"]] as const;

export function SettingsForm({ theme, typeAnywhere }: { theme: "SYSTEM" | "DAY" | "NIGHT"; typeAnywhere: boolean }) {
  const [current, setCurrent] = useOptimistic(theme);
  const [typing, setTyping] = useOptimistic(typeAnywhere);
  const [saving, startTransition] = useTransition();
  return (
    <section className="panel">
      <div className="panel-head"><h1 className="panel-title">Settings</h1><span className="text-xs text-quiet" role="status">{saving ? "Saving…" : "Changes save as you make them"}</span></div>
      <div role="radiogroup" aria-labelledby="theme-label" className="border-b border-rule/60 px-4 py-4">
        <h2 id="theme-label" className="mb-2 font-semibold">Theme</h2>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {THEMES.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 py-1">
              <input type="radio" name="theme" className="size-4 accent-index" checked={current === value} onChange={() => {
                applyTheme(value);
                startTransition(async () => {
                  setCurrent(value);
                  await saveSettingsAction({ theme: value });
                });
              }} />
              {label}
            </label>
          ))}
        </div>
      </div>
      <label className="flex items-start gap-3 px-4 py-4">
        <input type="checkbox" className="mt-0.5 size-4 accent-index" checked={typing} onChange={(e) => {
          const next = e.target.checked;
          startTransition(async () => {
            setTyping(next);
            await saveSettingsAction({ typeAnywhere: next });
          });
        }} />
        <span>
          <span className="block font-semibold">Start a command by typing anywhere</span>
          <span className="text-quiet">Turn this off if you use a screen reader or voice control. The / key still opens the command bar.</span>
        </span>
      </label>
    </section>
  );
}

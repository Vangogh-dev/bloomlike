"use client";

import { useId, useState } from "react";
import { runCommand } from "@/lib/client/desk-bus";
import { MAX_COMPARE } from "@/lib/ranges";

/** The pointer-friendly twin of "AAPL chart vs MSFT". */
export function CompareForm({ symbol, label, current }: { symbol: string; label: string; current: string[] }) {
  const id = useId();
  const [value, setValue] = useState("");
  const full = current.length >= MAX_COMPARE;
  return (
    <form
      className="flex flex-wrap items-center gap-2 px-1 max-md:px-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        const range = new URLSearchParams(location.search).get("range") ?? "";
        void runCommand(`$${symbol} chart ${range.toLowerCase()} vs ${[...current, value.trim()].join(" ")}`);
        setValue("");
      }}
    >
      <label htmlFor={id} className="text-quiet max-md:w-full">Compare {label} with</label>
      <input id={id} value={value} onChange={(e) => setValue(e.target.value)} disabled={full} placeholder={full ? "Four at most" : "MSFT"} className="field w-36 font-mono" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      <button type="submit" className="btn" disabled={full}>Add to chart</button>
    </form>
  );
}

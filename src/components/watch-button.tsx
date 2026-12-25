"use client";

import { runCommand } from "@/lib/client/desk-bus";

export interface Watching {
  /** Every list that holds this instrument. */
  lists: string[];
  /** The list that adding and removing acts on. */
  open: string;
  inOpen: boolean;
}

export function WatchButton({ symbol, label, watching: w }: { symbol: string; label: string; watching: Watching }) {
  return (
    <div className="flex items-center gap-3 text-xs">
      {w.lists.length > 0 && <span className="narrow max-w-56 truncate text-quiet max-md:hidden">In {w.lists.join(", ")}</span>}
      <button
        type="button" className="link whitespace-nowrap px-1 py-1.5 text-sm" onClick={() => runCommand(w.inOpen ? `watch remove ${symbol}` : `watch add ${symbol}`)}
        aria-label={w.inOpen ? `Remove ${label} from ${w.open}` : `Add ${label} to ${w.open}`} title={w.inOpen ? `Remove from ${w.open}` : `Add to ${w.open}`}
      >
        {w.inOpen ? "Unwatch" : "Watch"}
      </button>
    </div>
  );
}

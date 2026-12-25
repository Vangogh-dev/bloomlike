"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { focusCommand, runCommand } from "@/lib/client/desk-bus";
import { FIELDS, PRESETS } from "@/lib/screen/fields";

export function ScreenForm({ query, saved }: { query: string; saved: { name: string; query: string }[] }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(query);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [showFields, setShowFields] = useState(false);
  const go = (q: string) => router.push(q.trim() ? `/screen?q=${encodeURIComponent(q.trim())}` : "/screen");
  const current = saved.find((s) => s.query === query);

  return (
    <section className="panel" aria-label="Screen">
      <form className="flex flex-wrap items-center gap-2 px-3 py-3" onSubmit={(e) => { e.preventDefault(); go(value); }}>
        <label htmlFor={`${id}q`} className="sr-only">Filters</label>
        <input id={`${id}q`} value={value} onChange={(e) => setValue(e.target.value)} placeholder="pe<15 yield>3 sector:energy" className="field min-w-0 flex-1 basis-64 font-mono" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <button type="submit" className="btn btn-primary">Run screen</button>
        <button type="button" className="btn" onClick={() => setShowFields((v) => !v)} aria-expanded={showFields}>Fields</button>
        {query && !current && <button type="button" className="btn" onClick={() => setNaming(true)}>Save</button>}
        {current && <button type="button" className="btn" onClick={() => runCommand(`screen delete ${current.name}`)}>Delete saved</button>}
      </form>
      {naming && query && !current && (
        <form
          className="flex flex-wrap items-center gap-2 border-t border-rule px-3 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void runCommand(`screen ${query} save as ${name.trim()}`);
            setNaming(false);
            setName("");
          }}
        >
          <label htmlFor={`${id}name`} className="text-quiet">Name this screen</label>
          <input id={`${id}name`} autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="field w-56" />
          <button type="submit" className="btn btn-primary">Save screen</button>
          <button type="button" className="btn" onClick={() => setNaming(false)}>Cancel</button>
        </form>
      )}
      {showFields && (
        <dl className="grid gap-x-6 gap-y-1 border-t border-rule px-3 py-3 sm:grid-cols-2 xl:grid-cols-3">
          {FIELDS.map((f) => (
            <div key={f.key} className="flex items-baseline gap-2">
              <dt><button type="button" className="font-mono font-medium text-index" onClick={() => setValue((v) => `${v.trim()} ${f.key}>`.trim())}>{f.key}</button></dt>
              <dd className="text-quiet">{f.help}</dd>
            </div>
          ))}
          <div className="text-quiet sm:col-span-2 xl:col-span-3">
            Also <span className="font-mono text-ink">sector:tech</span>, <span className="font-mono text-ink">type:etf</span> and <span className="font-mono text-ink">sort:-yield</span>. Any other word searches names and industries.
          </div>
        </dl>
      )}
      <div className="flex gap-x-1 border-t border-rule px-2 max-md:overflow-x-auto md:flex-wrap">
        {[...saved.map((s) => ({ ...s, why: "Saved by you", mine: true })), ...PRESETS.map((p) => ({ ...p, mine: false }))].map((p) => (
          <button key={`${p.mine}${p.name}`} type="button" title={`${p.why}: ${p.query}`} aria-pressed={p.query === query} className="tab" onClick={() => { setValue(p.query); go(p.query); }}>
            {p.mine && <span aria-hidden="true" className="mr-1 inline-block h-2.5 w-[3px] bg-index align-[-1px]" />}
            {p.name}
          </button>
        ))}
        <button type="button" className="tab" onClick={() => focusCommand("screen ")}>Write your own</button>
      </div>
    </section>
  );
}

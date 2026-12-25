"use client";

import { focusCommand } from "@/lib/client/desk-bus";

/** An example that puts itself in the command bar, ready to run or change. */
export function TryCommand({ text }: { text: string }) {
  return (
    <button type="button" className="text-left font-mono text-index hover:underline" onClick={() => focusCommand(text)}>{text}</button>
  );
}

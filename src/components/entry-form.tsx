"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/(entry)/actions";

interface Props {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  mode: "signin" | "signup";
}

export function EntryForm({ action, mode }: Props) {
  const [state, submit, pending] = useActionState(action, {});
  const creating = mode === "signup";
  return (
    <form action={submit} className="space-y-4">
      {creating && <Field label="Name" name="name" autoComplete="name" defaultValue={state.name} />}
      <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state.email} />
      <Field label="Password" name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} hint={creating ? "At least 10 characters" : undefined} />
      {state.error && <p role="alert" className="border-l-[3px] border-down pl-3 font-medium">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn btn-primary min-h-10 w-full">{pending ? "One moment…" : creating ? "Create account" : "Sign in"}</button>
    </form>
  );
}

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between"><span className="font-semibold">{label}</span>{hint && <span className="text-xs text-quiet">{hint}</span>}</span>
      <input required className="field min-h-10" {...input} />
    </label>
  );
}

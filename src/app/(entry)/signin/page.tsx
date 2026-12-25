import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EntryForm } from "@/components/entry-form";
import { demoEnabled } from "@/lib/demo";
import { demoAction, signInAction } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <Suspense><Demo /></Suspense>
      <h2 className="mb-4 text-lg font-semibold">Sign in</h2>
      <EntryForm action={signInAction} mode="signin" />
      <p className="mt-5 text-quiet">New here? <Link href="/signup" className="link">Create an account</Link></p>
    </>
  );
}

/** Read at request time, so one build can run with or without the demo. */
async function Demo() {
  await connection();
  if (!demoEnabled()) return null;
  return (
    <form action={demoAction} className="mb-8 border-b border-rule pb-8">
      <button type="submit" className="btn btn-primary min-h-11 w-full text-base">Open the demo desk</button>
      <p className="mt-2 text-xs text-quiet">No account needed. It comes with lists, screens and history.</p>
    </form>
  );
}

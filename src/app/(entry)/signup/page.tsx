import type { Metadata } from "next";
import Link from "next/link";
import { EntryForm } from "@/components/entry-form";
import { signUpAction } from "../actions";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <h2 className="mb-4 text-lg font-semibold">Create an account</h2>
      <EntryForm action={signUpAction} mode="signup" />
      <p className="mt-5 text-quiet">Already have one? <Link href="/signin" className="link">Sign in</Link></p>
    </>
  );
}

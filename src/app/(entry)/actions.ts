"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { z } from "zod";
import { signIn } from "@/auth";
import { db } from "@/lib/db";
import { DEMO_EMAIL } from "@/lib/demo";
import { hashPassword } from "@/lib/password";
import { DAY, reserve } from "@/lib/rate-window";
import { giveStarterLists } from "@/lib/services/starter";

export interface FormState {
  error?: string;
  email?: string;
  name?: string;
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  try {
    await signIn("password", { email, password: String(form.get("password") ?? ""), redirectTo: "/market" });
    return {};
  } catch (e) {
    if (!(e instanceof AuthError)) throw e; // The redirect after success travels as an error.
    const throttled = "code" in e && e.code === "throttled";
    return { email, error: throttled ? "Too many attempts for this address. Wait 15 minutes and try again." : "That email and password do not match an account." };
  }
}

export async function demoAction(): Promise<void> {
  await signIn("demo", { redirectTo: "/market" });
}

const SignUp = z.object({
  name: z.string().trim().min(1, "Tell us what to call you.").max(60, "Keep the name under 60 characters."),
  email: z.email("That does not look like an email address.").max(200),
  password: z.string().min(10, "Use at least 10 characters for the password.").max(200),
});

export async function signUpAction(_: FormState, form: FormData): Promise<FormState> {
  const kept = { email: String(form.get("email") ?? "").trim(), name: String(form.get("name") ?? "") };
  const input = SignUp.safeParse({ ...kept, password: form.get("password") });
  if (!input.success) return { ...kept, error: input.error.issues[0].message };

  const from = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "direct";
  if (!(await reserve(`signup:${from}`, DAY, 20))) return { ...kept, error: "Too many new accounts from this network today. Try again tomorrow." };

  const email = input.data.email.toLowerCase();
  if (email === DEMO_EMAIL || (await db.user.findUnique({ where: { email }, select: { id: true } }))) {
    return { ...kept, error: "That address already has an account. Sign in instead." };
  }
  const user = await db.user.create({ data: { email, name: input.data.name, passwordHash: await hashPassword(input.data.password) } });
  await giveStarterLists(user.id);
  await signIn("password", { email, password: input.data.password, redirectTo: "/market" });
  return {};
}

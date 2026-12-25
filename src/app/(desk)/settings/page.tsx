import type { Metadata } from "next";
import { SettingsForm } from "@/components/settings-form";
import { SignOutButton } from "@/components/sign-out-button";
import { Streamed } from "@/components/skeleton";
import { DEMO_EMAIL } from "@/lib/demo";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <Streamed><SettingsScreen /></Streamed>;
}

async function SettingsScreen() {
  const user = await requireUser();
  return (
    <div className="max-w-2xl space-y-3 max-md:space-y-2">
      <SettingsForm theme={user.theme} typeAnywhere={user.typeAnywhere} />
      <section className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div>
          <h2 className="font-semibold">{user.name}</h2>
          <p className="text-quiet">{user.email === DEMO_EMAIL ? "Shared demo account. Changes here are visible to everyone using it." : user.email}</p>
        </div>
        <SignOutButton />
      </section>
    </div>
  );
}

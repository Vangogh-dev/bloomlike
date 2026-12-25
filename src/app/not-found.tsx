import Link from "next/link";
import { Mark } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-sm">
        <Mark className="size-10" />
        <h1 className="wide mt-4 text-xl font-bold">Nothing lines up here</h1>
        <p className="mt-1 text-base text-quiet">That page or list does not exist, or belongs to someone else.</p>
        <Link href="/market" className="btn btn-primary mt-4">Open the market board</Link>
      </div>
    </main>
  );
}

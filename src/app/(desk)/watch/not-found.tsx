import Link from "next/link";
import { Empty } from "@/components/bits";

export default function ListNotFound() {
  return (
    <div className="panel">
      <Empty title="That list is gone">
        <p>It was deleted, or it belongs to another account.</p>
        <Link href="/watch" className="btn mt-3">Open your watchlist</Link>
      </Empty>
    </div>
  );
}

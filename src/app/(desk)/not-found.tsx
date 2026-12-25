import Link from "next/link";
import { Empty } from "@/components/bits";
import { TryCommand } from "@/components/try-command";

export default function DeskNotFound() {
  return (
    <div className="panel">
      <Empty title="Nothing in the universe by that name">
        <p>Check the ticker, or search by company in the command bar: <TryCommand text="microsoft" /></p>
        <Link href="/market" className="btn mt-3">Open the market board</Link>
      </Empty>
    </div>
  );
}

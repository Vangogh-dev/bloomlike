"use client";

import { Empty } from "@/components/bits";

export default function DeskError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel">
      <Empty title="This screen did not load">
        <p>The database or a data source may be restarting.</p>
        <button type="button" className="btn btn-primary mt-3" onClick={reset}>Load it again</button>
      </Empty>
    </div>
  );
}

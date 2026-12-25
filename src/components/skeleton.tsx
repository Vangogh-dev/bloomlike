import { Suspense, type ReactNode } from "react";

/** Holds a screen's shape while its data streams in, so moving between screens answers at once. */
export function Streamed({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Skeleton />}>{children}</Suspense>;
}

function Skeleton() {
  return (
    <div role="status" aria-label="Loading" className="late space-y-3 max-md:space-y-2">
      <div className="panel h-20" />
      <div className="grid gap-3 max-md:gap-2 md:grid-cols-3">
        <div className="panel h-72 md:col-span-2" />
        <div className="panel h-72" />
      </div>
    </div>
  );
}

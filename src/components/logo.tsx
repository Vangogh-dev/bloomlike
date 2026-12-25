/**
 * Two scales meet and exactly one pair of ticks lines up: that is how a vernier is read.
 * The upper scale has ticks every 6 units, the lower every 5, so only the third matches.
 */
export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2">
        <path d="M4 5v7M10 5v7M22 5v7M28 5v7" />
        <path d="M6 20v7M11 20v7M21 20v7M26 20v7" />
      </g>
      <path d="M16 3v26" stroke="var(--index)" strokeWidth="3" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark />
      <span className="wide text-[1.02rem] font-bold tracking-[0.02em]">Vernier</span>
    </span>
  );
}

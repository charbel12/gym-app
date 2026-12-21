export function PageSkeleton() {
  return (
    <div
      className="sc-fade-in"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading"
    >
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="sc-skel h-7 w-40" />
          <div className="sc-skel mt-2 h-3 w-56" />
        </div>
        <div className="sc-skel h-10 w-28" />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="border border-[var(--sc-border)] bg-white p-3.5"
          >
            <div className="sc-skel h-3 w-20" />
            <div className="sc-skel mt-2 h-7 w-16" />
            <div className="sc-skel mt-2 h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="border border-[var(--sc-border)] bg-white p-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="sc-skel mb-2 h-8 w-full last:mb-0" />
        ))}
      </div>
    </div>
  );
}

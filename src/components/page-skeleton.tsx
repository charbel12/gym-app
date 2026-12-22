import { cn } from "@/lib/utils";

/** Placeholders shaped like the page that is loading, so nothing jumps. */
export function PageSkeleton({
  stats = 0,
  columns = 1,
  tiles = 0,
  rows = 8,
}: {
  stats?: number;
  columns?: 1 | 2;
  tiles?: number;
  rows?: number;
}) {
  const panel = (
    <div className="rounded-lg border border-line bg-surface p-4">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="sc-skel mb-3 h-8 w-full last:mb-0" />
      ))}
    </div>
  );
  return (
    <div className="sc-delayed" aria-busy="true" aria-label="Loading">
      <div className="sc-skel mb-2 h-8 w-40" />
      <div className="sc-skel mb-4 h-4 w-56" />
      {stats ? (
        <div
          className={cn(
            "mb-4 grid gap-3",
            stats === 4 ? "grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-3",
          )}
        >
          {Array.from({ length: stats }, (_, i) => (
            <div key={i} className="sc-skel h-24" />
          ))}
        </div>
      ) : null}
      {tiles ? (
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
          {Array.from({ length: tiles }, (_, i) => (
            <div key={i} className="sc-skel h-24" />
          ))}
        </div>
      ) : columns === 2 ? (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          {panel}
          {panel}
        </div>
      ) : (
        panel
      )}
    </div>
  );
}

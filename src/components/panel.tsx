import { cn } from "@/lib/utils";

export function Panel({
  title,
  action,
  flush,
  className,
  children,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  /** No inner padding, for a table that reaches the edges. */
  flush?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-lg border border-line bg-surface",
        !flush && "p-4",
        className,
      )}
    >
      {title ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2",
            flush ? "border-b border-line p-4" : "mb-3",
          )}
        >
          <h2 className="flex items-center gap-2 font-heading text-base font-semibold">
            <span aria-hidden className="sc-gold h-4 w-1 rounded-full" />
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

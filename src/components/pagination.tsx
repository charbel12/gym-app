import Link from "next/link";

type Params = Record<string, string | undefined>;

/** Previous / next links that keep the other query parameters. */
export function Pagination({
  pathname,
  params,
  page,
  pageSize,
  total,
}: {
  pathname: string;
  params: Params;
  page: number;
  pageSize: number;
  total: number;
}) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;

  const href = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value && key !== "page") query.set(key, value);
    }
    if (target > 1) query.set("page", String(target));
    const suffix = query.toString();
    return suffix ? `${pathname}?${suffix}` : pathname;
  };
  const link =
    "sc-pressable inline-flex min-h-10 items-center max-sm:min-h-11 rounded-lg border border-line bg-surface px-3 font-medium hover:bg-neutral-tint";
  const disabled = "inline-flex min-h-10 items-center max-sm:min-h-11 px-3 text-subtle opacity-50";

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-sm"
    >
      <p className="text-xs text-subtle">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} prefetch={false} className={link}>
            Previous
          </Link>
        ) : (
          <span className={disabled}>Previous</span>
        )}
        {page < pages ? (
          <Link href={href(page + 1)} prefetch={false} className={link}>
            Next
          </Link>
        ) : (
          <span className={disabled}>Next</span>
        )}
      </div>
    </nav>
  );
}

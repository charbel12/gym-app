import Link from "next/link";
import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";

export type ListRow = {
  key: string | number;
  href: string;
  label: string;
  value: React.ReactNode;
  /** 0 to 1: draws a bar under the row, for comparing rows. */
  share?: number;
};

/** A short ranked list: a name on the left, a figure on the right. */
export function ListPanel({
  title,
  rows,
  empty,
  names = true,
}: {
  title: string;
  rows: ListRow[];
  empty: string;
  /** The labels are names, shown capitalized. */
  names?: boolean;
}) {
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-subtle">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row) => (
            <li key={row.key}>
              <Link
                href={row.href}
                prefetch={false}
                className="block min-h-11 py-2 text-sm hover:underline"
              >
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "min-w-0 truncate font-medium",
                      names && "capitalize",
                    )}
                  >
                    {row.label}
                  </span>
                  <span className="shrink-0 tabular-nums">{row.value}</span>
                </span>
                {row.share === undefined ? null : (
                  <span aria-hidden className="mt-1 block h-1.5">
                    <span
                      className="sc-gold block h-full rounded-e bg-brand"
                      style={{ width: `${row.share * 100}%` }}
                    />
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

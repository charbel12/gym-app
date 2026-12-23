import Link from "next/link";

export type Column = {
  header: string;
  end?: boolean;
  /** A header that sorts: where it leads and how the column is sorted now. */
  sort?: { href: string; direction?: "ascending" | "descending" };
};
export type Row = {
  key: React.Key;
  cells: React.ReactNode[];
  selected?: boolean;
  /** The first cell holds a `.sc-row-link`, which covers the whole row. */
  clickable?: boolean;
};

/**
 * A table that becomes a stack of labelled cards on a phone. Styled from
 * `.sc-table` so that long lists do not repeat class names on every cell.
 */
export function DataTable({
  columns,
  rows,
}: {
  columns: Column[];
  rows: Row[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="sc-table">
        <thead>
          <tr>
            {columns.map((column, i) => (
              <th
                key={i}
                className={column.end ? "text-end" : undefined}
                aria-sort={column.sort?.direction}
              >
                {column.sort ? (
                  <Link
                    href={column.sort.href}
                    prefetch={false}
                    scroll={false}
                    className="sc-sort"
                  >
                    {column.header}
                    <span aria-hidden>
                      {column.sort.direction === "ascending"
                        ? "↑"
                        : column.sort.direction === "descending"
                          ? "↓"
                          : "↕"}
                    </span>
                  </Link>
                ) : (
                  column.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              className={row.clickable ? "relative" : undefined}
              aria-selected={row.selected || undefined}
            >
              {row.cells.map((cell, i) => (
                <td
                  key={i}
                  data-label={i ? columns[i].header || undefined : undefined}
                  className={columns[i].end ? "text-end" : undefined}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

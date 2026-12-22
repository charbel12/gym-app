import { formatMoney, type MoneySettings } from "@/lib/money";

type Day = { date: string; membership: number; retail: number };

const weekday = (date: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

/**
 * Stacked columns for the last seven days. A day without income has no bar.
 * Each column can be focused to read its values.
 */
export function IncomeChart({
  days,
  money,
}: {
  days: Day[];
  money: MoneySettings;
}) {
  const max = Math.max(...days.map((d) => d.membership + d.retail), 1);
  const share = (cents: number) => `${(cents / max) * 100}%`;
  const sum = (key: "membership" | "retail") =>
    days.reduce((total, d) => total + d[key], 0);

  return (
    <figure>
      <ul className="flex items-stretch gap-2">
        {days.map((day) => {
          const total = day.membership + day.retail;
          const label = `${weekday(day.date)} ${day.date}: memberships ${formatMoney(day.membership, money)}, retail ${formatMoney(day.retail, money)}`;
          return (
            <li key={day.date} className="min-w-0 flex-1">
              <div
                tabIndex={0}
                role="img"
                aria-label={label}
                className="group relative flex flex-col rounded-sm"
              >
                <div className="flex h-32 flex-col justify-end gap-0.5 border-b border-line">
                  {day.retail ? (
                    <div
                      className="rounded-t-sm bg-ink"
                      style={{ height: share(day.retail) }}
                    />
                  ) : null}
                  {day.membership ? (
                    <div
                      className={
                        day.retail ? "bg-brand" : "rounded-t-sm bg-brand"
                      }
                      style={{ height: share(day.membership) }}
                    />
                  ) : null}
                </div>
                <span className="mt-1 text-center text-xs text-subtle">
                  {weekday(day.date)}
                </span>
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-surface tabular-nums group-hover:block group-focus:block">
                  {formatMoney(total, money)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-subtle">
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-sm bg-brand" />
          Memberships {formatMoney(sum("membership"), money)}
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-sm bg-ink" />
          Retail {formatMoney(sum("retail"), money)}
        </span>
      </figcaption>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer py-1 text-subtle">
          Show as a table
        </summary>
        <table className="mt-1 w-full tabular-nums">
          <thead className="text-subtle">
            <tr>
              <th className="text-start font-medium">Day</th>
              <th className="text-end font-medium">Memberships</th>
              <th className="text-end font-medium">Retail</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <td>{day.date}</td>
                <td className="text-end">
                  {formatMoney(day.membership, money)}
                </td>
                <td className="text-end">{formatMoney(day.retail, money)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

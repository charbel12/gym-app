import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/closing/print-button";
import { formatLbp, formatUsd } from "@/lib/closing";
import { isDate } from "@/lib/dates";
import { getClosingDay, getSettings } from "@/lib/queries";

const KINDS = ["Sale", "Payment", "Refund", "Expense", "Exchange"] as const;

/** Totals only, so that it stays on one sheet however busy the day was. */
export default async function ClosingSummaryPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!isDate(date)) notFound();
  const { day, closing } = await getClosingDay(date);
  if (!closing) notFound();
  const settings = await getSettings();

  const total = (kind: (typeof KINDS)[number], drawer: "usd" | "lbp") =>
    day.lines
      .filter((l) => l.kind === kind)
      .reduce((sum, l) => sum + l[drawer], 0);
  const rows: [string, number, number][] = [
    ["Opening", closing.openingUsdCents, closing.openingLbp],
    ...KINDS.map(
      (kind): [string, number, number] => [
        `Cash: ${kind.toLowerCase()}s`,
        total(kind, "usd"),
        total(kind, "lbp"),
      ],
    ),
    [
      "Expected",
      closing.openingUsdCents + day.usd,
      closing.openingLbp + day.lbp,
    ],
    ["Counted", closing.countedUsdCents, closing.countedLbp],
    ["Difference", closing.differenceUsdCents, closing.differenceLbp],
  ];
  const when = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: settings.timezone,
  });

  return (
    <div className="max-w-xl">
      <div className="mb-4 flex items-center justify-between gap-2 print:hidden">
        <Link href={`/closing?date=${date}`} className="text-sm underline">
          Back to cash closing
        </Link>
        <PrintButton />
      </div>
      <div className="rounded-lg border border-line bg-surface p-6 text-sm print:border-0 print:p-0">
        <h1 className="font-heading text-2xl font-bold">{settings.gymName}</h1>
        <p className="mb-4">Cash closing for {date}</p>
        <table className="w-full tabular-nums">
          <thead className="text-subtle">
            <tr>
              <th className="py-1 text-start font-medium" />
              <th className="py-1 text-end font-medium">USD</th>
              <th className="py-1 text-end font-medium">LBP</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, usd, lbp]) => (
              <tr
                key={label}
                className={
                  label === "Expected" || label === "Difference"
                    ? "border-t border-ink font-semibold"
                    : "border-t border-line"
                }
              >
                <td className="py-1">{label}</td>
                <td className="py-1 text-end">{formatUsd(usd)}</td>
                <td className="py-1 text-end">{formatLbp(lbp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4">
          Not in the drawer: card {formatUsd(day.other.card)}, transfer{" "}
          {formatUsd(day.other.transfer)}
        </p>
        {day.assumed ? (
          <p>{day.assumed} older record(s) counted as USD.</p>
        ) : null}
        {closing.note ? <p className="mt-2">Note: {closing.note}</p> : null}
        <p className="mt-2">
          Closed by {closing.closedBy}, {when.format(new Date(closing.closedAt))}
          {closing.changed ? " · Changed after closing" : ""}
          {closing.reopenedAt ? " · Reopened since" : ""}
        </p>
        <p className="mt-8">Signature: ______________________</p>
      </div>
    </div>
  );
}

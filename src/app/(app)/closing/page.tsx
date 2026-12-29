import Link from "next/link";
import { faEye, faLockOpen } from "@fortawesome/free-solid-svg-icons";
import { CloseDayForm } from "@/components/closing/close-day-form";
import { ExchangeDialog } from "@/components/closing/exchange-dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { FaIcon } from "@/components/fa-icon";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAppMode, isHostedProcess } from "@/data/context";
import { getSyncStatus } from "@/data/sync";
import { reopenDayAction, voidExpenseAction } from "@/lib/actions";
import { formatLbp, formatUsd } from "@/lib/closing";
import { isDate } from "@/lib/dates";
import { getActor, isOwnerRole } from "@/lib/permissions";
import {
  getClosingDay,
  getSettings,
  getToday,
  listClosings,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

export default async function ClosingPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const today = await getToday();
  const date =
    isDate(params.date) && params.date <= today ? params.date : today;
  const settings = await getSettings();
  const { day, closing, openingUsdCents, openingLbp } =
    await getClosingDay(date);
  const history = await listClosings();
  const actor = await getActor();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const closed = closing && !closing.reopenedAt ? closing : null;
  const waiting =
    (await getAppMode()) === "cloud" && !isHostedProcess()
      ? (await getSyncStatus()).pendingCount
      : 0;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeStyle: "short",
    timeZone: settings.timezone,
  });
  const off = (usd: number, lbp: number) => (
    <span
      className={cn(
        "font-semibold",
        usd || lbp ? "text-danger" : "text-success",
      )}
    >
      {usd || lbp ? `${formatUsd(usd)} · ${formatLbp(lbp)}` : "Balanced"}
    </span>
  );

  return (
    <div>
      <PageHeader
        title="Cash closing"
        description="Count the drawer and compare it with what was recorded"
        action={closed ? null : <ExchangeDialog rate={settings.usdToLbpRate} />}
      />

      <form key={date} className="mb-4 flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="date">Day</Label>
          <Input
            id="date"
            type="date"
            name="date"
            max={today}
            defaultValue={date}
            className="w-44"
          />
        </div>
        <SubmitButton variant="secondary" pendingLabel="Loading…">
          <FaIcon icon={faEye} />
          Show
        </SubmitButton>
      </form>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_24rem]">
        <Panel title="Cash in and out" flush className="min-w-0">
          {day.lines.length === 0 ? (
            <p className="p-4 text-sm text-subtle">No cash moved on {date}.</p>
          ) : (
            <DataTable
              columns={[
                { header: "Time" },
                { header: "What" },
                { header: "USD", end: true },
                { header: "LBP", end: true },
              ]}
              rows={day.lines.map((line) => ({
                key: line.key,
                cells: [
                  time.format(new Date(line.at)),
                  <span key="what">
                    <span className="block">{line.kind}</span>
                    <span className="block text-xs whitespace-normal text-subtle">
                      {line.label}
                    </span>
                    {owner && !closed && line.kind === "Expense" ? (
                      <ConfirmDialog
                        trigger="Void"
                        label={`Void expense: ${line.label}`}
                        title="Void this expense?"
                        confirm="Void expense"
                        action={voidExpenseAction}
                        fields={{ id: line.key.slice(1) }}
                        success="Expense voided"
                      >
                        For a wrong entry. It stops counting in the drawer. Any
                        stock received with it stays.
                      </ConfirmDialog>
                    ) : null}
                  </span>,
                  line.usd ? formatUsd(line.usd) : "—",
                  line.lbp ? formatLbp(line.lbp) : "—",
                ],
              }))}
            />
          )}
          <p className="border-t border-line p-4 text-xs text-subtle">
            Card {formatUsd(day.other.card)} and transfer{" "}
            {formatUsd(day.other.transfer)} are not counted in the drawer.
            {day.assumed
              ? ` ${day.assumed} older record${day.assumed === 1 ? "" : "s"} did not say which currency; counted as USD.`
              : ""}
          </p>
        </Panel>

        <Panel title={closed ? `Closed · ${date}` : `Count · ${date}`}>
          {closed ? (
            <div className="space-y-3 text-sm">
              {closed.changed ? (
                <p className="rounded-lg bg-warning-tint p-2 text-warning">
                  Changed after closing: cash was recorded or removed for this
                  day since it was counted.
                </p>
              ) : null}
              <p>
                Counted {formatUsd(closed.countedUsdCents)} and{" "}
                {formatLbp(closed.countedLbp)}, by {closed.closedBy}
              </p>
              <p>{off(closed.differenceUsdCents, closed.differenceLbp)}</p>
              {closed.note ? <p>{closed.note}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/closing/${date}`}
                  className="sc-pressable inline-flex min-h-10 items-center rounded-lg bg-brand px-4 font-semibold hover:bg-brand-hover"
                >
                  Summary to print
                </Link>
                {owner ? (
                  <ConfirmDialog
                    trigger={
                      <>
                        <FaIcon icon={faLockOpen} />
                        Reopen
                      </>
                    }
                    label={`Reopen ${date}`}
                    title="Reopen this day?"
                    confirm="Reopen day"
                    action={reopenDayAction}
                    fields={{ date }}
                    success="Day reopened"
                  >
                    <p className="text-sm">
                      The drawer for {date} will need counting again.
                    </p>
                  </ConfirmDialog>
                ) : null}
              </div>
            </div>
          ) : (
            <CloseDayForm
              key={date}
              date={date}
              openingUsdCents={closing?.openingUsdCents ?? openingUsdCents}
              openingLbp={closing?.openingLbp ?? openingLbp}
              movedUsdCents={day.usd}
              movedLbp={day.lbp}
              rate={settings.usdToLbpRate}
              waiting={waiting}
            />
          )}
        </Panel>
      </div>

      <Panel title="Past closings" flush className="mt-4">
        {history.length === 0 ? (
          <EmptyState>No day has been closed yet.</EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Day" },
              { header: "Difference" },
              { header: "Note" },
              { header: "By" },
            ]}
            rows={history.map((h) => ({
              key: h.id,
              clickable: true,
              cells: [
                <Link
                  key="day"
                  href={`/closing?date=${h.businessDate}`}
                  prefetch={false}
                  className="sc-row-link"
                >
                  {h.businessDate}
                </Link>,
                <span key="off">
                  {off(h.differenceUsdCents, h.differenceLbp)}
                  {h.reopenedAt ? " · Reopened" : ""}
                  {h.changed && !h.reopenedAt
                    ? " · Changed after closing"
                    : ""}
                </span>,
                <span key="note" className="whitespace-normal">
                  {h.note ?? "—"}
                </span>,
                h.closedBy,
              ],
            }))}
          />
        )}
      </Panel>
    </div>
  );
}

import Link from "next/link";
import { faFilter } from "@fortawesome/free-solid-svg-icons";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { ExportLink } from "@/components/export-link";
import { FaIcon } from "@/components/fa-icon";
import { MoneyText } from "@/components/money-text";
import { RefundSaleDialog } from "@/components/money/refund-dialogs";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Panel } from "@/components/panel";
import { StatCard } from "@/components/stat-card";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, isDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getActor, isOwnerRole } from "@/lib/permissions";
import {
  compareIncome,
  periodPresets,
  previousPeriod,
} from "@/lib/periods";
import {
  PAGE_SIZE,
  getIncomeTotal,
  getRevenue,
  getSettings,
  getToday,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
}) {
  const params = await searchParams;
  const today = await getToday();
  const from = isDate(params.from) ? params.from : addDays(today, -30);
  const to = isDate(params.to) ? params.to : today;
  const settings = await getSettings();
  const revenue = await getRevenue(from, to, params.page);
  const actor = await getActor();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const money = {
    currency: settings.currency,
    usdToLbpRate: settings.usdToLbpRate,
  };
  const before = previousPeriod(from, to);
  const previous = await getIncomeTotal(before.from, before.to);

  return (
    <div>
      <PageHeader
        title="Revenue"
        description="Money in and money given back"
        action={
          owner ? (
            <div className="flex flex-wrap gap-2">
              <ExportLink
                kind="ledger"
                params={{ from, to }}
                label="Export ledger"
              />
              <ExportLink kind="payments" params={{ from, to }} label="Payments" />
              <ExportLink kind="sales" params={{ from, to }} label="Sales" />
            </div>
          ) : null
        }
      />

      <nav aria-label="Period" className="mb-3 flex flex-wrap gap-2">
        {periodPresets(today).map((preset) => {
          const on = preset.from === from && preset.to === to;
          return (
            <Link
              key={preset.label}
              href={`/revenue?from=${preset.from}&to=${preset.to}`}
              prefetch={false}
              aria-current={on ? "true" : undefined}
              className={cn(
                "sc-pressable inline-flex min-h-9 items-center rounded-lg border px-3 text-sm font-medium max-sm:min-h-11",
                on
                  ? "border-ink bg-ink text-surface"
                  : "border-line bg-surface hover:bg-neutral-tint",
              )}
            >
              {preset.label}
            </Link>
          );
        })}
      </nav>

      <form
        key={`${from}:${to}`}
        className="mb-4 flex flex-wrap items-end gap-2"
      >
        <div className="space-y-1">
          <Label htmlFor="from">From</Label>
          <Input
            id="from"
            type="date"
            name="from"
            defaultValue={from}
            className="w-44"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="to">To</Label>
          <Input
            id="to"
            type="date"
            name="to"
            defaultValue={to}
            className="w-44"
          />
        </div>
        <SubmitButton variant="secondary" pendingLabel="Loading…">
          <FaIcon icon={faFilter} />
          Apply
        </SubmitButton>
      </form>

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Income"
          value={formatMoney(revenue.total, settings)}
          hint={`${compareIncome(revenue.total, previous)} (${formatMoney(previous, settings)}, ${before.from} to ${before.to})`}
        />
        <StatCard
          label="Refunds"
          value={formatMoney(revenue.refundTotal, settings)}
        />
        {/* Only older records: expenses can no longer be added. */}
        {revenue.expenseTotal ? (
          <StatCard
            label="Expenses"
            value={formatMoney(revenue.expenseTotal, settings)}
          />
        ) : null}
        <StatCard
          label="Net"
          value={formatMoney(revenue.net, settings)}
          hint={revenue.expenseTotal ? "Income less refunds and expenses" : "Income less refunds"}
        />
      </div>
      <p className="mb-4 text-sm text-subtle">
        Memberships {formatMoney(revenue.membershipTotal, settings)} · Retail{" "}
        {formatMoney(revenue.retailTotal, settings)} · Gross profit on goods
        with a known cost {formatMoney(revenue.profit.cents, settings)}
        {revenue.profit.unknownItems
          ? ` (${revenue.profit.unknownItems} sold with no cost recorded)`
          : ""}
      </p>

      <Panel flush>
        {revenue.entries.length === 0 ? (
          <EmptyState>
            No income in this range. Try widening the dates or recording a sale.
          </EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Date" },
              { header: "Source" },
              { header: "Description" },
              { header: "Amount", end: true },
              { header: "", end: true },
            ]}
            rows={revenue.entries.map((e) => ({
              key: e.id,
              cells: [
                e.date,
                e.source,
                e.description,
                <MoneyText
                  key="amount"
                  cents={e.amountCents}
                  money={settings}
                  className="font-medium"
                />,
                // The desk may only give back what was sold today.
                <span key="do" className="inline-flex items-center gap-2">
                  {e.receipt ? (
                    <Link
                      href={e.receipt}
                      prefetch={false}
                      className="text-sm underline"
                    >
                      Receipt
                    </Link>
                  ) : null}
                  {e.sale && (owner || e.sale.soldOn === today) ? (
                  <RefundSaleDialog
                    key={`refund-${e.sale.items.map((i) => i.left).join()}`}
                    saleId={e.sale.id}
                    method={e.sale.method}
                    items={e.sale.items}
                    money={money}
                  />
                  ) : null}
                </span>,
              ],
            }))}
          />
        )}
        <Pagination
          pathname="/revenue"
          params={params}
          page={revenue.page}
          pageSize={PAGE_SIZE}
          total={revenue.count}
        />
      </Panel>
    </div>
  );
}

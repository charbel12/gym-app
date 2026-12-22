import { faBan, faFilter } from "@fortawesome/free-solid-svg-icons";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { AddExpenseDialog } from "@/components/expenses/add-expense-dialog";
import { FaIcon } from "@/components/fa-icon";
import { NativeSelect } from "@/components/form-fields";
import { MoneyText } from "@/components/money-text";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Panel } from "@/components/panel";
import { StatCard } from "@/components/stat-card";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { voidExpenseAction } from "@/lib/actions";
import { EXPENSE_CATEGORIES } from "@/lib/categories";
import { addDays, isDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getActor, isOwnerRole } from "@/lib/permissions";
import {
  PAGE_SIZE,
  getSettings,
  getToday,
  listExpenses,
} from "@/lib/queries";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    category?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const today = await getToday();
  const from = isDate(params.from) ? params.from : addDays(today, -30);
  const to = isDate(params.to) ? params.to : today;
  const category = EXPENSE_CATEGORIES.find((c) => c === params.category);
  const settings = await getSettings();
  const actor = await getActor();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const money = {
    currency: settings.currency,
    usdToLbpRate: settings.usdToLbpRate,
  };
  const { rows, count, page, total } = await listExpenses({
    from,
    to,
    category,
    page: params.page,
  });

  return (
    <div>
      <PageHeader
        title="Expenses"
        description="Money the gym spends. A mistake is voided, not deleted."
        action={<AddExpenseDialog money={money} />}
      />

      <form
        key={`${from}:${to}:${category ?? ""}`}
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
        <div className="space-y-1">
          <Label htmlFor="category-filter">Category</Label>
          <NativeSelect
            id="category-filter"
            name="category"
            defaultValue={category ?? ""}
            className="w-44"
          >
            <option value="">All</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </NativeSelect>
        </div>
        <SubmitButton variant="secondary" pendingLabel="Loading…">
          <FaIcon icon={faFilter} />
          Apply
        </SubmitButton>
      </form>

      <div className="mb-4 max-w-xs">
        <StatCard
          label="Spent in this range"
          value={formatMoney(total, settings)}
        />
      </div>

      <Panel flush>
        {rows.length === 0 ? (
          <EmptyState>No expenses in this range.</EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Date" },
              { header: "Category" },
              { header: "What for" },
              { header: "Amount", end: true },
              { header: "", end: true },
            ]}
            rows={rows.map((e) => ({
              key: e.id,
              cells: [
                e.date,
                e.category,
                <span key="what">
                  <span className={e.voidedAt ? "line-through" : undefined}>
                    {e.description}
                  </span>
                  <span className="block text-xs text-subtle capitalize">
                    {e.method} · {e.createdBy}
                    {e.voidedAt ? " · Voided" : ""}
                  </span>
                </span>,
                <MoneyText
                  key="amount"
                  cents={e.amountCents}
                  money={settings}
                  className={
                    e.voidedAt ? "text-subtle line-through" : "font-medium"
                  }
                />,
                owner && !e.voidedAt ? (
                  <ConfirmDialog
                    key="void"
                    trigger={
                      <>
                        <FaIcon icon={faBan} />
                        Void
                      </>
                    }
                    label={`Void ${e.description}`}
                    title="Void this expense?"
                    confirm="Void expense"
                    action={voidExpenseAction}
                    fields={{ id: String(e.id) }}
                    success="Expense voided"
                  >
                    <p className="text-sm">
                      {e.category}: {e.description},{" "}
                      {formatMoney(e.amountCents, settings)}
                    </p>
                  </ConfirmDialog>
                ) : null,
              ],
            }))}
          />
        )}
        <Pagination
          pathname="/expenses"
          params={params}
          page={page}
          pageSize={PAGE_SIZE}
          total={count}
        />
      </Panel>
    </div>
  );
}

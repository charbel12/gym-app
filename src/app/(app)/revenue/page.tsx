import { faFilter } from "@fortawesome/free-solid-svg-icons";
import { PageHeader } from "@/components/page-header";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { Pagination } from "@/components/pagination";
import {
  PAGE_SIZE,
  ensureSeeded,
  getRevenue,
  getSettings,
  sqlDaysAgo,
  sqlToday,
} from "@/lib/queries";

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
}) {
  await ensureSeeded();
  const params = await searchParams;
  const today = sqlToday();
  const defaultFrom = sqlDaysAgo(30);
  const from = params.from || defaultFrom;
  const to = params.to || today;
  const settings = await getSettings();
  const revenue = await getRevenue(from, to, params.page);

  return (
    <div>
      <PageHeader
        title="Revenue"
        description="Membership payments and retail sales in one ledger"
      />

      <form className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end">
        <div>
          <label className="mb-1 block text-xs text-[var(--sc-subtle)]">
            From
          </label>
          <Input
            type="date"
            name="from"
            defaultValue={from}
            className="h-10 w-auto bg-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-[var(--sc-subtle)]">
            To
          </label>
          <Input
            type="date"
            name="to"
            defaultValue={to}
            className="h-10 w-auto bg-white"
          />
        </div>
        <SubmitButton
          pendingLabel="Loading…"
          className="h-10 bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
        >
          <FaIcon icon={faFilter} />
          Apply
        </SubmitButton>
      </form>

      <section className="mb-6 grid gap-4 sm:grid-cols-3">
        {[
          { label: "Period total", value: revenue.total },
          { label: "Memberships", value: revenue.membershipTotal },
          { label: "Retail", value: revenue.retailTotal },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="border border-[var(--sc-border)] bg-white p-5"
          >
            <p className="text-sm text-[var(--sc-subtle)]">{kpi.label}</p>
            <p className="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-tight">
              {formatMoney(kpi.value, settings)}
            </p>
          </div>
        ))}
      </section>

      <div className="overflow-hidden border border-[var(--sc-border)] bg-white">
        {revenue.entries.length === 0 ? (
          <p className="p-8 text-center text-sm text-[var(--sc-subtle)]">
            No income in this range. Try widening the dates or recording a sale.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {revenue.entries.map((e) => (
                <TableRow key={e.id} className="transition-colors hover:bg-[#f7f7f7]">
                  <TableCell>{e.date.slice(0, 10)}</TableCell>
                  <TableCell>
                    <span
                      className={
                        e.source === "Membership"
                          ? "inline-flex rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800"
                          : "inline-flex rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-800"
                      }
                    >
                      {e.source}
                    </span>
                  </TableCell>
                  <TableCell>{e.description}</TableCell>
                  <TableCell className="text-right font-medium">
                    {formatMoney(e.amountCents, settings)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <Pagination
          pathname="/revenue"
          params={params}
          page={revenue.page}
          pageSize={PAGE_SIZE}
          total={revenue.count}
        />
      </div>
    </div>
  );
}

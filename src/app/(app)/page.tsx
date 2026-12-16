import Link from "next/link";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { ensureSeeded, getDashboard, getSettings } from "@/lib/queries";

export default async function DashboardPage() {
  await connection();
  ensureSeeded();
  const settings = getSettings();
  const data = getDashboard();
  const maxBar = Math.max(
    ...data.days.map((d) => d.membership + d.retail),
    1,
  );

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Front desk overview — memberships, stock, and today’s income"
        action={
          <Link
            href="/members"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--forge-lime)] px-4 text-sm font-semibold text-[var(--forge-shell)] hover:bg-[#c8ff5a]"
          >
            Open members
          </Link>
        }
      />

      <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Active members",
            value: String(data.activeMembers),
            hint: "Current roster",
          },
          {
            label: "Expiring in 7 days",
            value: String(data.expiring.length),
            hint: "Needs renewal outreach",
            warn: true,
          },
          {
            label: "Today’s income",
            value: formatMoney(data.todayIncome, settings.currency),
            hint: "Memberships + retail",
          },
          {
            label: "Low stock SKUs",
            value: String(data.lowStock.length),
            hint: data.lowStock.map((p) => p.name).slice(0, 3).join(" · ") || "All healthy",
            warn: data.lowStock.length > 0,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-[10px] border border-[var(--forge-border)] bg-white p-5"
          >
            <p className="text-sm text-[var(--forge-subtle)]">{kpi.label}</p>
            <p className="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-tight">
              {kpi.value}
            </p>
            <p
              className={`mt-1.5 text-xs ${kpi.warn ? "text-amber-700" : "text-emerald-700"}`}
            >
              {kpi.hint}
            </p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-[10px] border border-[var(--forge-border)] bg-white p-5">
          <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold">
            Expiring soon
          </h2>
          {data.expiring.length === 0 ? (
            <p className="text-sm text-[var(--forge-subtle)]">
              No subscriptions ending in the next 7 days.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Ends</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.expiring.map((row) => (
                  <TableRow key={row.id} className="transition-colors hover:bg-[#FAFBF8]">
                    <TableCell className="font-medium">{row.memberName}</TableCell>
                    <TableCell>{row.planName}</TableCell>
                    <TableCell>{row.endDate}</TableCell>
                    <TableCell>
                      <StatusBadge status="expiring" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="rounded-[10px] border border-[var(--forge-border)] bg-white p-5">
          <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold">
            Income mix (7 days)
          </h2>
          <div className="flex h-36 items-end gap-2.5">
            {data.days.map((d) => {
              const total = d.membership + d.retail;
              const height = `${Math.max(8, (total / maxBar) * 100)}%`;
              return (
                <div
                  key={d.date}
                  className="forge-bar flex-1 rounded-t-md bg-gradient-to-t from-[#8BC922] to-[var(--forge-lime)]"
                  style={{ height }}
                  title={`${d.date}: ${formatMoney(total, settings.currency)}`}
                />
              );
            })}
          </div>
          <div className="mt-4 flex gap-4 text-xs text-[var(--forge-subtle)]">
            <span>
              <span className="mr-1.5 inline-block size-2 rounded-sm bg-[var(--forge-lime)]" />
              Memberships{" "}
              {formatMoney(
                data.days.reduce((s, d) => s + d.membership, 0),
                settings.currency,
              )}
            </span>
            <span>
              <span className="mr-1.5 inline-block size-2 rounded-sm bg-[#222822]" />
              Retail{" "}
              {formatMoney(
                data.days.reduce((s, d) => s + d.retail, 0),
                settings.currency,
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

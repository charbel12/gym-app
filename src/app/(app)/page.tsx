import Link from "next/link";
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
  await ensureSeeded();
  const settings = await getSettings();
  const data = await getDashboard();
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
            className="sc-pressable inline-flex h-10 items-center justify-center rounded-lg bg-[var(--sc-yellow)] px-4 text-sm font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            Open members
          </Link>
        }
      />

      <section className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Active members",
            value: String(data.activeMembers),
            hint: "Current roster",
          },
          {
            label: "Expiring in 7 days",
            value: String(data.expiringCount),
            hint: "Needs renewal outreach",
            warn: true,
          },
          {
            label: "Today’s income",
            value: formatMoney(data.todayIncome, settings),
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
            className="border border-[var(--sc-border)] bg-white p-3.5"
          >
            <p className="text-xs text-[var(--sc-subtle)]">{kpi.label}</p>
            <p className="mt-1 font-[family-name:var(--font-display)] text-2xl tracking-tight">
              {kpi.value}
            </p>
            <p
              className={`mt-1 text-[11px] ${kpi.warn ? "text-amber-700" : "text-[var(--sc-subtle)]"}`}
            >
              {kpi.hint}
            </p>
          </div>
        ))}
      </section>

      <section className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 overflow-hidden border border-[var(--sc-border)] bg-white p-4">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-base font-semibold">
            Expiring soon
          </h2>
          {data.expiring.length === 0 ? (
            <p className="text-sm text-[var(--sc-subtle)]">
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
                  <TableRow key={row.id} className="transition-colors hover:bg-[#f7f7f7]">
                    <TableCell className="font-medium">
                      <Link
                        href={`/members/${row.memberId}`}
                        prefetch={false}
                        className="hover:underline"
                      >
                        {row.memberName}
                      </Link>
                    </TableCell>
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
          {data.expiringCount > data.expiring.length ? (
            <Link
              href="/plans?filter=expiring"
              className="mt-3 inline-block text-sm font-medium hover:underline"
            >
              See all {data.expiringCount}
            </Link>
          ) : null}
        </div>

        <div className="min-w-0 border border-[var(--sc-border)] bg-white p-4">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-base font-semibold">
            Income mix (7 days)
          </h2>
          <div className="flex h-32 items-end gap-1.5">
            {data.days.map((d) => {
              const total = d.membership + d.retail;
              const height = `${Math.max(8, (total / maxBar) * 100)}%`;
              return (
                <div
                  key={d.date}
                  className="sc-bar flex-1 bg-[var(--sc-yellow)]"
                  style={{ height }}
                  title={`${d.date}: ${formatMoney(total, settings)}`}
                />
              );
            })}
          </div>
          <div className="mt-3 flex gap-4 text-[11px] text-[var(--sc-subtle)]">
            <span>
              <span className="mr-1.5 inline-block size-2 bg-[var(--sc-yellow)]" />
              Memberships{" "}
              {formatMoney(
                data.days.reduce((s, d) => s + d.membership, 0),
                settings,
              )}
            </span>
            <span>
              <span className="mr-1.5 inline-block size-2 bg-[var(--sc-black)]" />
              Retail{" "}
              {formatMoney(
                data.days.reduce((s, d) => s + d.retail, 0),
                settings,
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

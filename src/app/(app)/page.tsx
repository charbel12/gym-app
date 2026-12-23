import Link from "next/link";
import { IncomeChart } from "@/components/income-chart";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { RenewDialog } from "@/components/subscriptions/subscription-actions";
import { daysLeftLabel, renewalEnd } from "@/lib/membership";
import { formatMoney } from "@/lib/money";
import {
  getCheckInStats,
  getDashboard,
  getSettings,
  getTotalOwed,
  getToday,
  listSessions,
} from "@/lib/queries";
import { addDays } from "@/lib/dates";
import { daysSinceBackup } from "@/data/backup";
import { isHostedProcess } from "@/data/context";
import { getActor, isOwnerRole } from "@/lib/permissions";

export default async function DashboardPage() {
  const settings = await getSettings();
  const actor = await getActor();
  const age = daysSinceBackup();
  const visits = await getCheckInStats();
  const day = await getToday();
  const classes = await listSessions(day, addDays(day, 1));
  const classTime = new Intl.DateTimeFormat("en-GB", {
    timeStyle: "short",
    timeZone: settings.timezone,
  });
  // Never backed up is normal on the first page of a new install.
  const backupLate =
    !isHostedProcess() &&
    Boolean(actor && isOwnerRole(actor.role)) &&
    age !== null &&
    age >= 3;
  const data = await getDashboard();
  const owed = await getTotalOwed();
  const groups = [
    {
      title: "Expiring in the next 7 days",
      rows: data.expiring,
      status: "expiring",
      empty: "No subscriptions end in the next 7 days.",
      note: (endDate: string) => daysLeftLabel(endDate, data.today),
    },
    {
      title: "Expired this week",
      rows: data.expiredRecently,
      status: "expired",
      empty: "Nobody lapsed in the last 7 days.",
      note: (endDate: string) => `Ended ${endDate}`,
    },
  ];

  return (
    <div>
      <PageHeader title="Dashboard" description="What needs doing today" />
      {backupLate ? (
        <p role="alert" className="mb-4 rounded-lg bg-warning-tint p-3 text-sm text-warning">
          No backup in the last 3 days.{" "}
          <Link href="/settings/backups" className="underline">
            Check backups
          </Link>
        </p>
      ) : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Active members"
          value={data.activeMembers}
          href="/members?filter=active"
        />
        <StatCard
          label="Check-ins today"
          value={visits.today}
          href="/check-in"
        />
        <StatCard
          label="Today’s income"
          value={formatMoney(data.todayIncome, settings)}
          hint="Memberships and retail"
        />
        <StatCard
          label="Expiring in 7 days"
          value={data.expiringCount}
          href="/renewals"
        />
        <StatCard
          label="Low stock products"
          value={data.lowStock.length}
          href="/inventory?filter=low"
        />
        <StatCard
          label="Owed by members"
          value={formatMoney(owed, settings)}
          href={owed ? "/members?filter=owes" : undefined}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-4">
          {groups.map((group) => (
            <Panel key={group.title} title={group.title}>
              {group.rows.length === 0 ? (
                <p className="text-sm text-subtle">{group.empty}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {group.rows.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center gap-3 py-2"
                    >
                      <Link
                        href={`/members/${row.memberId}`}
                        prefetch={false}
                        className="min-h-11 min-w-0 flex-1 py-1 hover:underline"
                      >
                        <span className="block truncate font-medium">
                          {row.memberName}
                        </span>
                        <span className="block text-xs text-subtle tabular-nums">
                          {row.planName} · {group.note(row.endDate)}
                        </span>
                      </Link>
                      <StatusBadge status={group.status} />
                      <RenewDialog
                        small
                        subscriptionId={row.id}
                        memberName={row.memberName}
                        planName={row.planName}
                        priceCents={row.priceCents}
                        money={{
                          currency: settings.currency,
                          usdToLbpRate: settings.usdToLbpRate,
                        }}
                        newEndDate={renewalEnd(
                          row,
                          row.durationDays,
                          data.today,
                        )}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {group.status === "expiring" &&
              data.expiringCount > data.expiring.length ? (
                <Link
                  href="/renewals"
                  className="mt-2 inline-block text-sm font-medium underline"
                >
                  See all {data.expiringCount}
                </Link>
              ) : null}
            </Panel>
          ))}
        </div>

        <div className="min-w-0 space-y-4">
          {classes.length ? (
            <Panel title="Today’s classes">
              <ul className="divide-y divide-line text-sm">
                {classes.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/schedule/${c.id}`}
                      prefetch={false}
                      className="flex min-h-11 items-center justify-between gap-2 py-2 hover:underline"
                    >
                      <span className="font-medium">
                        {classTime.format(new Date(c.startsAt))} {c.name}
                      </span>
                      <span className="tabular-nums">
                        {c.cancelledAt ? "Cancelled" : `${c.taken} of ${c.capacity}`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <Panel title="Low stock">
            {data.lowStock.length === 0 ? (
              <p className="text-sm text-subtle">Everything is in stock.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.lowStock.slice(0, 6).map((product) => (
                  <li key={product.id}>
                    <Link
                      href="/inventory?filter=low"
                      prefetch={false}
                      className="flex min-h-11 items-center justify-between gap-2 py-2 text-sm hover:underline"
                    >
                      <span className="min-w-0 truncate font-medium">
                        {product.name}
                      </span>
                      <span className="flex items-center gap-2 tabular-nums">
                        {product.quantityOnHand} left
                        <StatusBadge
                          status={
                            product.quantityOnHand < 0 ? "check stock" : "low"
                          }
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Busiest hours, last 30 days">
            {visits.busiest.length === 0 ? (
              <p className="text-sm text-subtle">No check-ins yet.</p>
            ) : (
              <ul className="space-y-2 text-sm tabular-nums">
                {visits.busiest.map(([hour, count]) => (
                  <li key={hour} className="flex items-center gap-2">
                    <span className="w-12">{hour}:00</span>
                    <span className="h-3 flex-1">
                      <span
                        className="block h-full rounded-e bg-brand"
                        style={{
                          width: `${(count / Math.max(...visits.busiest.map((b) => b[1]))) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="w-10 text-end">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Income, last 7 days">
            <IncomeChart days={data.days} money={settings} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

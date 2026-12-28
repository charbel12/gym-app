import Link from "next/link";
import {
  faBell,
  faCartShopping,
  faCashRegister,
  faUserPlus,
} from "@fortawesome/free-solid-svg-icons";
import { ListPanel } from "@/components/dashboard/list-panel";
import { FaIcon } from "@/components/fa-icon";
import { IncomeChart } from "@/components/income-chart";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { RenewDialog } from "@/components/subscriptions/subscription-actions";
import { daysLeftLabel, renewalEnd } from "@/lib/membership";
import { formatMoney } from "@/lib/money";
import {
  getDashboard,
  getDashboardInsights,
  getIncomeTotal,
  getRevenue,
  getSettings,
  getTotalOwed,
} from "@/lib/queries";
import { addDays, gymDate } from "@/lib/dates";
import { compareIncome } from "@/lib/periods";
import { daysSinceBackup, readBackupOptions } from "@/data/backup";
import { isHostedProcess } from "@/data/context";
import { getActor, isOwnerRole } from "@/lib/permissions";

const ACTIONS = [
  { href: "/members?add=1", label: "Add member", icon: faUserPlus },
  { href: "/sell", label: "New sale", icon: faCartShopping },
  { href: "/renewals", label: "Send reminders", icon: faBell },
  { href: "/closing", label: "Close the day", icon: faCashRegister },
];

export default async function DashboardPage() {
  const settings = await getSettings();
  const actor = await getActor();
  const age = daysSinceBackup();
  // Never backed up is normal on the first page of a new install.
  const owner = !isHostedProcess() && Boolean(actor && isOwnerRole(actor.role));
  const backupLate = owner && age !== null && age >= 3;
  // An unplugged or full drive would otherwise go unnoticed for years.
  const copyFailing = owner && Boolean(readBackupOptions().copyError);
  const data = await getDashboard();
  const owed = await getTotalOwed();
  const insights = await getDashboardInsights();
  const monthStart = `${data.today.slice(0, 7)}-01`;
  const month = await getRevenue(monthStart, data.today);
  // The same days of last month, or all of it if it was shorter.
  const lastEnd = addDays(monthStart, -1);
  const lastStart = `${lastEnd.slice(0, 7)}-01`;
  const sameDay = addDays(lastStart, Number(data.today.slice(8)) - 1);
  const before = await getIncomeTotal(
    lastStart,
    sameDay < lastEnd ? sameDay : lastEnd,
  );
  const mostUnits = Math.max(1, ...insights.topProducts.map((p) => p.units));
  const mostMembers = Math.max(1, ...insights.byPlan.map((p) => p.members));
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
      {backupLate || copyFailing ? (
        <p role="alert" className="mb-4 rounded-lg bg-warning-tint p-3 text-sm text-warning">
          {backupLate
            ? "No backup in the last 3 days."
            : "The last backup was not copied to your second folder."}{" "}
          <Link href="/settings/backups" className="underline">
            Check backups
          </Link>
        </p>
      ) : null}

      <nav aria-label="Quick actions" className="mb-4 flex flex-wrap gap-2">
        {ACTIONS.map((action, i) => (
          <Link
            key={action.href}
            href={action.href}
            prefetch={false}
            className={`sc-pressable inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm max-sm:min-h-11 ${
              i === 0
                ? "sc-gold bg-brand font-semibold text-ink"
                : "border border-line bg-surface font-medium hover:border-ink"
            }`}
          >
            <FaIcon icon={action.icon} />
            {action.label}
          </Link>
        ))}
      </nav>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Active members"
          value={data.activeMembers}
          href="/members?filter=active"
        />
        <StatCard
          label="New members this month"
          value={insights.joinedThisMonth}
          href="/members"
        />
        <StatCard
          label="Today’s income"
          value={formatMoney(data.todayIncome, settings)}
          hint="Memberships and retail"
        />
        <StatCard
          label="This month’s income"
          value={formatMoney(month.total, settings)}
          hint={compareIncome(month.total, before)}
          href="/revenue"
        />
        <StatCard
          label="Net this month"
          value={formatMoney(month.net, settings)}
          hint={`After ${formatMoney(month.refundTotal, settings)} refunds${month.expenseTotal ? ` and ${formatMoney(month.expenseTotal, settings)} expenses` : ""}`}
          href="/revenue"
        />
        <StatCard
          label="Owed by members"
          value={formatMoney(owed, settings)}
          href={owed ? "/members?filter=owes" : undefined}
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
                          <span className="capitalize">{row.memberName}</span>
                        </span>
                        <span className="block text-xs text-subtle tabular-nums">
                          <span className="capitalize">{row.planName}</span> · {group.note(row.endDate)}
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
          <ListPanel
            title="Latest transactions this month"
            names={false}
            empty="Nothing has been paid this month."
            rows={month.entries.slice(0, 8).map((entry) => ({
              key: entry.id,
              href: entry.receipt ?? "/revenue",
              label: entry.description,
              value: `${entry.source} · ${formatMoney(entry.amountCents, settings)}`,
            }))}
          />
          <ListPanel
            title="Owes the most"
            empty="Nobody owes anything."
            rows={insights.owing.map((member) => ({
              key: member.id,
              href: `/members/${member.id}`,
              label: member.name,
              value: formatMoney(member.cents, settings),
            }))}
          />
          <ListPanel
            title="Newest members"
            empty="No members yet."
            rows={insights.newest.map((member) => ({
              key: member.id,
              href: `/members/${member.id}`,
              label: member.name,
              value: gymDate(member.createdAt, settings.timezone),
            }))}
          />
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title="Income, last 7 days">
            <IncomeChart days={data.days} money={settings} />
          </Panel>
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
                        <span className="capitalize">{product.name}</span>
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
          <ListPanel
            title="Active members by plan"
            empty="No active memberships yet."
            rows={insights.byPlan.map((plan) => ({
              key: plan.id,
              href: "/plans",
              label: plan.name,
              value: plan.members,
              share: plan.members / mostMembers,
            }))}
          />
          <ListPanel
            title="Best sellers this month"
            empty="No products sold this month."
            rows={insights.topProducts.map((product) => ({
              key: product.id,
              href: "/inventory",
              label: product.name,
              value: `${product.units} sold · ${formatMoney(product.cents, settings)}`,
              share: product.units / mostUnits,
            }))}
          />
        </div>
      </div>
    </div>
  );
}

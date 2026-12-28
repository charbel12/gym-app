import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { MoneyText } from "@/components/money-text";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Panel } from "@/components/panel";
import { PlanForms } from "@/components/plans/plan-forms";
import { StatusBadge } from "@/components/status-badge";
import { getActor, isOwnerRole } from "@/lib/permissions";
import {
  PAGE_SIZE,
  getSettings,
  listLiveSubscriptions,
  listPlans,
} from "@/lib/queries";

export default async function PlansPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  const params = await searchParams;
  const expiringOnly = params.filter === "expiring";
  const plans = await listPlans();
  const settings = await getSettings();
  const { rows: subs, total, page } = await listLiveSubscriptions({
    page: params.page,
    expiringOnly,
  });
  const actor = await getActor();
  const canEdit = Boolean(actor && isOwnerRole(actor.role));

  return (
    <div>
      <PageHeader
        title="Plans"
        description="What you sell, and who is on it"
        action={
          canEdit ? (
            <PlanForms
              currency={settings.currency}
              usdToLbpRate={settings.usdToLbpRate}
            />
          ) : null
        }
      />

      <Panel flush className="mb-4">
        {plans.length === 0 ? (
          <EmptyState>No plans yet.</EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Plan" },
              { header: "Duration" },
              { header: "Price", end: true },
              { header: "Status" },
              { header: "", end: true },
            ]}
            rows={plans.map((p) => ({
              key: p.id,
              cells: [
                <span key="name">
                  <span className="capitalize block font-medium">{p.name}</span>
                  <span className="block text-xs text-subtle">
                    {p.description}
                  </span>
                </span>,
                `${p.durationDays} days`,
                <MoneyText key="price" cents={p.priceCents} money={settings} />,
                <StatusBadge
                  key="status"
                  status={p.active ? "active" : "inactive"}
                />,
                canEdit ? (
                  <PlanForms
                    key="actions"
                    plan={p}
                    currency={settings.currency}
                    usdToLbpRate={settings.usdToLbpRate}
                  />
                ) : null,
              ],
            }))}
          />
        )}
      </Panel>

      <Panel
        flush
        title={
          expiringOnly
            ? "Ending in the next 7 days"
            : "Active and frozen subscriptions"
        }
        action={
          <Link
            href={expiringOnly ? "/plans" : "/plans?filter=expiring"}
            className="text-sm font-medium underline"
          >
            {expiringOnly ? "Show all" : "Only expiring"}
          </Link>
        }
      >
        {subs.length === 0 ? (
          <EmptyState>
            No live subscriptions. Assign a plan from a member’s profile.
          </EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Member" },
              { header: "Plan" },
              { header: "From" },
              { header: "To" },
              { header: "Status" },
            ]}
            rows={subs.map((s) => ({
              key: s.id,
              clickable: true,
              cells: [
                <Link
                  key="member"
                  href={`/members/${s.memberId}`}
                  prefetch={false}
                  className="sc-row-link"
                >
                  <span className="capitalize">{s.memberName}</span>
                </Link>,
                <span key="name" className="capitalize">{s.planName}</span>,
                s.startDate,
                s.endDate,
                <StatusBadge key="status" status={s.status} />,
              ],
            }))}
          />
        )}
        <Pagination
          pathname="/plans"
          params={params}
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
        />
      </Panel>
    </div>
  );
}

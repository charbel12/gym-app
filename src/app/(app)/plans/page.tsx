import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { PlanForms } from "@/components/plans/plan-forms";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import {
  ensureSeeded,
  getSettings,
  listPlans,
  listSubscriptions,
} from "@/lib/queries";
import { getActor, isOwnerRole } from "@/lib/permissions";

export default async function PlansPage() {
  await ensureSeeded();
  const plans = await listPlans();
  const settings = await getSettings();
  const subs = await listSubscriptions();
  const actor = await getActor();
  const canEditCatalog = Boolean(actor && isOwnerRole(actor.role));

  return (
    <div>
      <PageHeader
        title="Plans & subscriptions"
        description="Catalog membership products and see who is on each plan"
        action={
          canEditCatalog ? (
            <PlanForms
              currency={settings.currency}
              usdToLbpRate={settings.usdToLbpRate}
            />
          ) : null
        }
      />

      <div className="mb-6 overflow-hidden border border-[var(--sc-border)] bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Plan</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Credits</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.map((p) => (
              <TableRow key={p.id} className="transition-colors hover:bg-[#f7f7f7]">
                <TableCell>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-[var(--sc-subtle)]">
                    {p.description}
                  </div>
                </TableCell>
                <TableCell>{p.durationDays} days</TableCell>
                <TableCell>
                  {formatMoney(p.priceCents, settings)}
                </TableCell>
                <TableCell>{p.classCredits ?? "—"}</TableCell>
                <TableCell>
                  <StatusBadge status={p.active ? "active" : "cancelled"} />
                </TableCell>
                <TableCell>
                  {canEditCatalog ? (
                    <PlanForms
                      plan={p}
                      currency={settings.currency}
                      usdToLbpRate={settings.usdToLbpRate}
                    />
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="border border-[var(--sc-border)] bg-white p-5">
        <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold">
          Active & frozen subscriptions
        </h2>
        {subs.filter((s) => s.status === "active" || s.status === "frozen")
          .length === 0 ? (
          <p className="text-sm text-[var(--sc-subtle)]">
            No live subscriptions. Assign a plan from a member’s detail page.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Window</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {subs
                .filter((s) => s.status === "active" || s.status === "frozen")
                .map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.memberName}</TableCell>
                    <TableCell>{s.planName}</TableCell>
                    <TableCell>
                      {s.startDate} → {s.endDate}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={s.status} />
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}

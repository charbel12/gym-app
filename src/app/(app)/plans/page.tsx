import { connection } from "next/server";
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

export default async function PlansPage() {
  await connection();
  ensureSeeded();
  const plans = listPlans();
  const settings = getSettings();
  const subs = listSubscriptions();

  return (
    <div>
      <PageHeader
        title="Plans & subscriptions"
        description="Catalog membership products and see who is on each plan"
        action={<PlanForms />}
      />

      <div className="mb-6 overflow-hidden rounded-[10px] border border-[var(--forge-border)] bg-white">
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
              <TableRow key={p.id} className="hover:bg-[#FAFBF8]">
                <TableCell>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-[var(--forge-subtle)]">
                    {p.description}
                  </div>
                </TableCell>
                <TableCell>{p.durationDays} days</TableCell>
                <TableCell>
                  {formatMoney(p.priceCents, settings.currency)}
                </TableCell>
                <TableCell>{p.classCredits ?? "—"}</TableCell>
                <TableCell>
                  <StatusBadge status={p.active ? "active" : "cancelled"} />
                </TableCell>
                <TableCell>
                  <PlanForms plan={p} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-[10px] border border-[var(--forge-border)] bg-white p-5">
        <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold">
          Active & frozen subscriptions
        </h2>
        {subs.filter((s) => s.status === "active" || s.status === "frozen")
          .length === 0 ? (
          <p className="text-sm text-[var(--forge-subtle)]">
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

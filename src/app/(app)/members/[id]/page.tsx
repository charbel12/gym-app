import Link from "next/link";
import { notFound } from "next/navigation";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { FaIcon } from "@/components/fa-icon";
import { MemberForms } from "@/components/members/member-forms";
import { SubscriptionActions } from "@/components/subscriptions/subscription-actions";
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
  PAGE_SIZE,
  getMemberDetail,
  getSettings,
  listPlans,
  getToday,
} from "@/lib/queries";
import { gymDate } from "@/lib/dates";
import { memberState, subscriptionState } from "@/lib/membership";

export default async function MemberDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ payments?: string }>;
}) {
  const { id } = await params;
  const requested = Math.floor(Number((await searchParams).payments));
  const paymentLimit = requested > PAGE_SIZE ? requested : PAGE_SIZE;
  const detail = await getMemberDetail(Number(id), paymentLimit);
  if (!detail) notFound();
  const settings = await getSettings();
  const today = await getToday();
  const plans = await listPlans(true);
  const { member, subscriptions, payments, paymentCount } = detail;

  return (
    <div>
      <PageHeader
        title={member.fullName}
        description={[member.email, member.phone].filter(Boolean).join(" · ")}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/members"
              className="sc-pressable inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--sc-border)] bg-white px-4 text-sm font-medium hover:bg-[#f7f7f7]"
            >
              <FaIcon icon={faArrowLeft} />
              Back
            </Link>
            <div className="min-w-[8rem]">
              <MemberForms mode="edit" member={member} />
            </div>
          </div>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <StatusBadge status={memberState(member, subscriptions, today)} />
        {member.notes ? (
          <span className="text-sm text-[var(--sc-subtle)]">{member.notes}</span>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="border border-[var(--sc-border)] bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">
              Subscriptions
            </h2>
            <SubscriptionActions
              mode="assign"
              memberId={member.id}
              plans={plans}
              hasValidPlan={subscriptions.some(
                (s) => subscriptionState(s, today) === "active",
              )}
            />
          </div>
          {subscriptions.length === 0 ? (
            <p className="text-sm text-[var(--sc-subtle)]">
              No subscriptions yet. Assign a plan to start billing.
            </p>
          ) : (
            <ul className="space-y-3">
              {subscriptions.map((s) => (
                <li
                  key={s.id}
                  className="rounded-lg border border-[var(--sc-border)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{s.planName}</p>
                      <p className="text-xs text-[var(--sc-subtle)]">
                        {s.startDate} → {s.endDate} ·{" "}
                        {formatMoney(s.planPriceCents, settings)}
                      </p>
                    </div>
                    <StatusBadge status={subscriptionState(s, today)} />
                  </div>
                  {subscriptionState(s, today) !== "cancelled" && (
                    <div className="mt-3">
                      <SubscriptionActions
                        mode="manage"
                        subscriptionId={s.id}
                        frozen={s.status === "frozen"}
                        expired={subscriptionState(s, today) === "expired"}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border border-[var(--sc-border)] bg-white p-5">
          <h2 className="mb-4 font-[family-name:var(--font-display)] text-lg font-semibold">
            Payment history
          </h2>
          {payments.length === 0 ? (
            <p className="text-sm text-[var(--sc-subtle)]">No payments yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{gymDate(p.paidAt, settings.timezone)}</TableCell>
                    <TableCell>{p.note || p.method}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatMoney(p.amountCents, settings)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {paymentCount > payments.length ? (
            <Link
              href={`/members/${member.id}?payments=${paymentLimit + PAGE_SIZE}`}
              prefetch={false}
              scroll={false}
              className="mt-3 inline-block text-sm font-medium hover:underline"
            >
              Show more ({paymentCount - payments.length} older)
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

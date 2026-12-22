import Link from "next/link";
import { notFound } from "next/navigation";
import { faQrcode, faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { DataTable } from "@/components/data-table";
import { FaIcon } from "@/components/fa-icon";
import { MemberForms } from "@/components/members/member-forms";
import { MoneyText } from "@/components/money-text";
import { RefundPaymentDialog } from "@/components/money/refund-dialogs";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { StatusBadge } from "@/components/status-badge";
import {
  AssignPlanDialog,
  FreezeButton,
  RecordPaymentDialog,
  RenewDialog,
} from "@/components/subscriptions/subscription-actions";
import { gymDate } from "@/lib/dates";
import {
  currentSubscription,
  daysLeftLabel,
  memberState,
  renewalEnd,
  subscriptionState,
} from "@/lib/membership";
import { formatMoney } from "@/lib/money";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { planOptions } from "@/lib/plan-label";
import {
  PAGE_SIZE,
  getMemberDetail,
  getCreditsLeft,
  getVisits,
  getUpcomingClasses,
  getSettings,
  getToday,
  listPlans,
} from "@/lib/queries";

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
  const plans = planOptions(await listPlans(true), settings);
  const { member, subscriptions, timeline, timelineCount, balanceCents } =
    detail;
  const actor = await getActor();
  const credits = await getCreditsLeft(subscriptions);
  const visits = await getVisits(member.id);
  const upcoming = await getUpcomingClasses(member.id);
  const visitTime = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: settings.timezone,
  });
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const money = {
    currency: settings.currency,
    usdToLbpRate: settings.usdToLbpRate,
  };

  // What the front desk most likely wants to renew: the current one, or the
  // one that ended last.
  const current = currentSubscription(subscriptions, today);
  const main =
    current ??
    [...subscriptions]
      .filter((s) => s.status !== "cancelled")
      .sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
  const remaining = !current
    ? main
      ? `Ended ${main.endDate}`
      : "No plan yet"
    : current.status === "frozen"
      ? "Frozen"
      : daysLeftLabel(current.endDate, today);
  const hasValidPlan = subscriptions.some(
    (s) => subscriptionState(s, today) === "active",
  );

  const renew = (s: (typeof subscriptions)[number], small?: boolean) => (
    <RenewDialog
      small={small}
      subscriptionId={s.id}
      memberName={member.fullName}
      planName={s.planName}
      priceCents={s.planPriceCents}
      money={money}
      newEndDate={renewalEnd(s, s.planDurationDays, today)}
    />
  );

  return (
    <div>
      <Link
        href="/members"
        className="mb-2 inline-flex min-h-8 items-center gap-2 text-sm text-subtle hover:underline max-sm:min-h-11"
      >
        <FaIcon icon={faArrowLeft} />
        Members
      </Link>
      <PageHeader
        title={member.fullName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={memberState(member, subscriptions, today)} />
            <span className="tabular-nums">{remaining}</span>
            {balanceCents ? (
              <span
                className={
                  balanceCents > 0
                    ? "font-semibold text-danger tabular-nums"
                    : "font-semibold text-success tabular-nums"
                }
              >
                {balanceCents > 0 ? "Owes" : "Credit"}{" "}
                {formatMoney(Math.abs(balanceCents), settings)}
              </span>
            ) : null}
            {member.phone ? <span>{member.phone}</span> : null}
            {member.email ? <span>{member.email}</span> : null}
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {main ? renew(main) : null}
            {balanceCents > 0 ? (
              <RecordPaymentDialog
                memberId={member.id}
                memberName={member.fullName}
                balanceCents={balanceCents}
                money={money}
              />
            ) : null}
            <AssignPlanDialog
              memberId={member.id}
              plans={plans}
              money={money}
              hasValidPlan={hasValidPlan}
              primary={!main}
            />
            <MemberForms mode="edit" member={member} />
            <Link
              href={`/members/${member.id}/card`}
              prefetch={false}
              className="sc-pressable inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:border-ink max-sm:min-h-11"
            >
              <FaIcon icon={faQrcode} />
              Member card
            </Link>
          </div>
        }
      />
      {member.notes ? <p className="mb-4 text-sm">{member.notes}</p> : null}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Subscriptions">
          {subscriptions.length === 0 ? (
            <p className="text-sm text-subtle">
              No subscriptions yet. Assign a plan to start billing.
            </p>
          ) : (
            <ul className="space-y-3">
              {subscriptions.map((s) => {
                const state = subscriptionState(s, today);
                return (
                  <li key={s.id} className="rounded-lg border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{s.planName}</p>
                        <p className="text-xs text-subtle tabular-nums">
                          {s.startDate} → {s.endDate} ·{" "}
                          {formatMoney(s.planPriceCents, settings)}
                        </p>
                        {credits.has(s.id) ? (
                          <p className="text-xs font-semibold">
                            Classes left: {credits.get(s.id)}
                          </p>
                        ) : null}
                      </div>
                      <StatusBadge status={state} />
                    </div>
                    {state !== "cancelled" ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {s.id !== main?.id ? renew(s, true) : null}
                        {state !== "expired" ? (
                          <FreezeButton
                            subscriptionId={s.id}
                            frozen={state === "frozen"}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {upcoming.length ? (
          <Panel title="Upcoming classes">
            <ul className="divide-y divide-line text-sm">
              {upcoming.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/schedule/${c.id}`}
                    prefetch={false}
                    className="flex justify-between gap-2 py-2 hover:underline"
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="tabular-nums">
                      {visitTime.format(new Date(c.startsAt))}
                      {c.status === "waitlist" ? " · Waiting" : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        <Panel title="Visits">
          <p className="text-sm font-medium">{visits.thisMonth} this month</p>
          {visits.recent.length ? (
            <ul className="mt-2 divide-y divide-line text-sm tabular-nums">
              {visits.recent.map((v) => (
                <li key={v.id} className="flex justify-between gap-2 py-1">
                  <span>{visitTime.format(new Date(v.checkedInAt))}</span>
                  {v.result === "override" ? (
                    <span className="text-warning">Let in: {v.reason}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-subtle">No visits yet.</p>
          )}
        </Panel>

        <Panel title="Charges and payments" flush>
          {timeline.length === 0 ? (
            <p className="p-4 text-sm text-subtle">Nothing yet.</p>
          ) : (
            <DataTable
              columns={[
                { header: "Date" },
                { header: "What" },
                { header: "Paid with" },
                { header: "Amount", end: true },
                { header: "", end: true },
              ]}
              rows={timeline.map((entry) => ({
                key: entry.key,
                cells: [
                  gymDate(entry.at, settings.timezone),
                  <span key="what">
                    <span className="block">
                      {entry.kind === "charge"
                        ? "Charged"
                        : entry.kind === "payment"
                          ? "Paid"
                          : "Refunded"}
                    </span>
                    <span className="block text-xs text-subtle">
                      {entry.note}
                    </span>
                  </span>,
                  entry.method ? (
                    <span key="method" className="capitalize">
                      {entry.method}
                      {entry.tenderedCurrency === "LBP" &&
                      entry.tenderedAmount !== null
                        ? ` · LBP ${entry.tenderedAmount.toLocaleString("en-US")}`
                        : ""}
                    </span>
                  ) : (
                    "—"
                  ),
                  <MoneyText
                    key="amount"
                    cents={entry.amountCents}
                    money={settings}
                    className={
                      entry.kind === "charge" ? "text-subtle" : "font-semibold"
                    }
                  />,
                  <span key="do" className="inline-flex items-center gap-2">
                    {entry.paymentId ? (
                      <Link
                        href={`/receipts/payment/${entry.paymentId}`}
                        prefetch={false}
                        className="text-sm underline"
                      >
                        Receipt
                      </Link>
                    ) : null}
                    {owner && entry.paymentId && entry.refundableCents > 0 ? (
                    <RefundPaymentDialog
                      key={`refund-${entry.refundableCents}`}
                      paymentId={entry.paymentId}
                      refundableCents={entry.refundableCents}
                      hasSubscription={entry.hasSubscription}
                      money={money}
                    />
                    ) : null}
                  </span>,
                ],
              }))}
            />
          )}
          {timelineCount > timeline.length ? (
            <Link
              href={`/members/${member.id}?payments=${paymentLimit + PAGE_SIZE}`}
              prefetch={false}
              scroll={false}
              className="m-4 inline-block text-sm font-medium underline"
            >
              Show more ({timelineCount - timeline.length} older)
            </Link>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}

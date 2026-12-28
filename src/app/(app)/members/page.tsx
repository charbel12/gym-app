import { ExportLink } from "@/components/export-link";
import { getActor, isOwnerRole } from "@/lib/permissions";
import Link from "next/link";
import { faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { FaIcon } from "@/components/fa-icon";
import { MemberForms } from "@/components/members/member-forms";
import { LiveSearch } from "@/components/live-search";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Panel } from "@/components/panel";
import { RowRenew } from "@/components/subscriptions/row-renew";
import { RenewDialog } from "@/components/subscriptions/subscription-actions";
import { StatusBadge } from "@/components/status-badge";
import { WhatsAppButton } from "@/components/renewals/whatsapp-button";
import { daysBetween, gymDate } from "@/lib/dates";
import { toWhatsAppNumber } from "@/lib/phone";
import { longDate, renderReminder, whatsappLink } from "@/lib/reminder";
import {
  currentSubscription,
  renewableSubscription,
  renewalEnd,
  daysLeftLabel,
  memberState,
  subscriptionState,
} from "@/lib/membership";
import { formatMoney } from "@/lib/money";
import { planOptions } from "@/lib/plan-label";
import {
  MEMBER_FILTERS,
  MEMBER_SORTS,
  type MemberSort,
  PAGE_SIZE,
  countMembersByFilter,
  getBalances,
  getLastReminders,
  getMember,
  getMemberSubscriptions,
  getSettings,
  getToday,
  listMembers,
  listPlans,
  type MemberFilter,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

const FILTER_NAMES: Record<MemberFilter, string> = {
  all: "All",
  active: "Active",
  expiring: "Expiring",
  expired: "Expired",
  frozen: "Frozen",
  none: "No plan",
  owes: "Owes money",
};

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{
    sort?: string;
    q?: string;
    id?: string;
    page?: string;
    filter?: string;
    add?: string;
  }>;
}) {
  const params = await searchParams;
  const filter =
    MEMBER_FILTERS.find((f) => f === params.filter) ?? ("all" as const);
  const sort: MemberSort =
    MEMBER_SORTS.find((v) => v === params.sort) ?? "name";
  const { rows: members, total, page } = await listMembers(
    params.q,
    params.page,
    filter,
    sort,
  );
  const counts = await countMembersByFilter();
  const subs = await getMemberSubscriptions(members.map((m) => m.id));
  const settings = await getSettings();
  const actor = await getActor();
  const today = await getToday();
  const balances = await getBalances(members.map((m) => m.id));
  const reminders = await getLastReminders(subs.map((s) => s.id));
  const plans = planOptions(await listPlans(true), settings);
  const selectedId = params.id ? Number(params.id) : members[0]?.id;
  // The selected member may be on another page or outside the search.
  const onPage = members.find((m) => m.id === selectedId);
  const selected =
    onPage ?? (selectedId ? await getMember(selectedId) : undefined) ?? null;
  const selectedSubs = onPage
    ? subs.filter((s) => s.memberId === onPage.id)
    : selected
      ? await getMemberSubscriptions([selected.id])
      : [];

  const money = {
    currency: settings.currency,
    usdToLbpRate: settings.usdToLbpRate,
  };
  const selectedRenewable = renewableSubscription(selectedSubs, today);

  const href = (values: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) {
      if (value) query.set(key, value);
    }
    const suffix = query.toString();
    return suffix ? `/members?${suffix}` : "/members";
  };

  // Clicking a header sorts by it; clicking again reverses.
  const sortHeader = (key: "name" | "ends") => ({
    href: href({
      q: params.q,
      filter: params.filter,
      sort: sort === key ? `${key}-desc` : key === "name" ? undefined : key,
    }),
    direction:
      sort === key
        ? ("ascending" as const)
        : sort === `${key}-desc`
          ? ("descending" as const)
          : undefined,
  });

  return (
    <div>
      <PageHeader
        title="Members"
        description={`${counts.all} in total`}
        action={
          <div className="flex flex-wrap gap-2">
          {actor && isOwnerRole(actor.role) ? (
            <ExportLink
              kind="members"
              params={{
                q: params.q,
                filter: filter === "all" ? undefined : filter,
              }}
            />
          ) : null}
          <MemberForms
            key={params.add ?? "closed"}
            mode="create"
            today={today}
            plans={plans}
            money={money}
            defaultOpen={Boolean(params.add)}
          />
          </div>
        }
      />

      <div className="mb-4 space-y-3">
        <LiveSearch
          term={params.q ?? ""}
          keep={{
            filter: filter === "all" ? undefined : filter,
            sort: params.sort,
          }}
        />
        <nav aria-label="Filter members" className="flex flex-wrap gap-2">
          {MEMBER_FILTERS.map((value) => (
            <Link
              key={value}
              href={href({
                q: params.q,
                filter: value === "all" ? undefined : value,
                sort: params.sort,
              })}
              prefetch={false}
              aria-current={value === filter ? "true" : undefined}
              className={cn(
                "sc-pressable inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium max-sm:min-h-11",
                value === filter
                  ? "border-ink bg-ink text-surface"
                  : "border-line bg-surface hover:bg-neutral-tint",
              )}
            >
              {FILTER_NAMES[value]}
              <span className="tabular-nums opacity-80">{counts[value]}</span>
            </Link>
          ))}
        </nav>
      </div>

      {members.length === 0 ? (
        <Panel>
          <EmptyState>No members match.</EmptyState>
        </Panel>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
          <Panel flush>
            <DataTable
              columns={[
                { header: "Member", sort: sortHeader("name") },
                { header: "Plan" },
                { header: "Status" },
                { header: "Days left", sort: sortHeader("ends") },
                { header: "" },
              ]}
              rows={members.map((m) => {
                const own = subs.filter((s) => s.memberId === m.id);
                const sub = currentSubscription(own, today);
                const renewable = renewableSubscription(own, today);
                // Offer a reminder in the same 7 days as the Renewals page.
                const ending =
                  sub &&
                  sub.status !== "frozen" &&
                  daysBetween(today, sub.endDate) <= 7
                    ? sub
                    : undefined;
                const number = ending
                  ? toWhatsAppNumber(m.phone, settings.defaultCountryCode)
                  : null;
                const sentAt = ending && reminders.get(ending.id);
                const reminded = sentAt
                  ? gymDate(sentAt, settings.timezone)
                  : null;
                const select = href({
                  q: params.q,
                  filter: params.filter,
                  sort: params.sort,
                  page: params.page,
                  id: String(m.id),
                });
                return {
                  key: m.id,
                  clickable: true,
                  selected: m.id === selectedId,
                  cells: [
                    <span key="name" className="flex flex-col">
                      {/* The link covers the row. Wide screens select; narrow ones open the page. */}
                      <Link
                        href={select}
                        prefetch={false}
                        scroll={false}
                        aria-current={m.id === selectedId ? "true" : undefined}
                        className="sc-row-link hidden xl:inline"
                      >
                        <span className="capitalize">{m.fullName}</span>
                      </Link>
                      <Link
                        href={`/members/${m.id}`}
                        prefetch={false}
                        className="sc-row-link xl:hidden"
                      >
                        <span className="capitalize">{m.fullName}</span>
                      </Link>
                      <span className="text-xs text-subtle tabular-nums">
                        {m.phone}
                      </span>
                    </span>,
                    <span key="name" className="capitalize">{(sub ?? renewable)?.planName ?? "—"}</span>,
                    <span key="status" className="inline-flex flex-col items-start">
                      <StatusBadge status={memberState(m, own, today)} />
                      {(balances.get(m.id) ?? 0) > 0 ? (
                        <span className="text-xs font-semibold text-danger">
                          Owes {formatMoney(balances.get(m.id)!, settings)}
                        </span>
                      ) : null}
                    </span>,
                    sub
                      ? sub.status === "frozen"
                        ? "Frozen"
                        : daysLeftLabel(sub.endDate, today)
                      : renewable
                        ? `Ended ${renewable.endDate}`
                        : "—",
                    renewable ? (
                      // Above the row link, so it can be pressed.
                      <span
                        key="renew"
                        className="relative z-10 inline-flex flex-wrap items-center justify-end gap-2"
                      >
                        {ending && number ? (
                          <WhatsAppButton
                            subscriptionId={ending.id}
                            memberName={m.fullName}
                            href={whatsappLink(
                              number,
                              renderReminder(settings.reminderTemplate, {
                                name: m.fullName,
                                plan: ending.planName,
                                gym: settings.gymName,
                                date: longDate(ending.endDate),
                              }),
                            )}
                          />
                        ) : null}
                        {reminded ? (
                          <span className="text-xs text-subtle">
                            {reminded === today
                              ? "Reminded today"
                              : `Reminded ${reminded}`}
                          </span>
                        ) : null}
                        <RowRenew
                          subscriptionId={renewable.id}
                          memberName={m.fullName}
                          planName={renewable.planName}
                          priceCents={renewable.planPriceCents}
                          money={money}
                          newEndDate={renewalEnd(
                            renewable,
                            renewable.planDurationDays,
                            today,
                          )}
                        />
                      </span>
                    ) : null,
                  ],
                };
              })}
            />
            <Pagination
              pathname="/members"
              params={params}
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
            />
          </Panel>

          {selected ? (
            <Panel className="sticky top-20 hidden xl:block">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-heading text-xl font-semibold">
                  <span className="capitalize">{selected.fullName}</span>
                </h2>
                <StatusBadge
                  status={memberState(selected, selectedSubs, today)}
                />
              </div>
              <p className="mt-1 text-sm break-words text-subtle">
                {[selected.phone, selected.email].filter(Boolean).join(" · ") ||
                  "No contact on file"}
              </p>
              {selected.notes ? (
                <p className="mt-3 text-sm">{selected.notes}</p>
              ) : null}
              <h3 className="mt-4 text-xs text-subtle">Subscriptions</h3>
              {selectedSubs.length === 0 ? (
                <p className="text-sm text-subtle">None yet</p>
              ) : (
                <ul className="mt-1 divide-y divide-line text-sm">
                  {selectedSubs.slice(0, 3).map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 py-2"
                    >
                      <span className="tabular-nums">
                        {s.planName} · ends {s.endDate}
                      </span>
                      <StatusBadge status={subscriptionState(s, today)} />
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {selectedRenewable ? (
                  <RenewDialog
                    key={selectedRenewable.id}
                    subscriptionId={selectedRenewable.id}
                    memberName={selected.fullName}
                    planName={selectedRenewable.planName}
                    priceCents={selectedRenewable.planPriceCents}
                    money={money}
                    newEndDate={renewalEnd(
                      selectedRenewable,
                      selectedRenewable.planDurationDays,
                      today,
                    )}
                  />
                ) : null}
                <Link
                  href={`/members/${selected.id}`}
                  className="sc-pressable inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-semibold hover:bg-neutral-tint"
                >
                  <FaIcon icon={faArrowRight} />
                  {selectedRenewable ? "Open profile" : "Open profile to add a plan"}
                </Link>
                <MemberForms
                  key={selected.id}
                  mode="edit"
                  member={selected}
                />
              </div>
            </Panel>
          ) : null}
        </div>
      )}
    </div>
  );
}

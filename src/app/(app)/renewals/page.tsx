import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Panel } from "@/components/panel";
import { WhatsAppButton } from "@/components/renewals/whatsapp-button";
import { RenewDialog } from "@/components/subscriptions/subscription-actions";
import { gymDate } from "@/lib/dates";
import { daysLeftLabel, renewalEnd } from "@/lib/membership";
import { toWhatsAppNumber } from "@/lib/phone";
import {
  RENEWALS_PAGE_SIZE,
  RENEWAL_TABS,
  getSettings,
  getToday,
  listRenewals,
  type RenewalTab,
} from "@/lib/queries";
import { longDate, renderReminder, whatsappLink } from "@/lib/reminder";
import { cn } from "@/lib/utils";

const TABS: Record<RenewalTab, { label: string; empty: string }> = {
  week: {
    label: "Next 7 days",
    empty: "No memberships end in the next 7 days.",
  },
  month: {
    label: "Next 30 days",
    empty: "No memberships end in the next 30 days.",
  },
  expired: {
    label: "Expired, last 30 days",
    empty: "Nobody lapsed in the last 30 days.",
  },
};

export default async function RenewalsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const params = await searchParams;
  const tab = RENEWAL_TABS.find((t) => t === params.tab) ?? "week";
  const settings = await getSettings();
  const today = await getToday();
  const money = {
    currency: settings.currency,
    usdToLbpRate: settings.usdToLbpRate,
  };
  const { rows, total, page } = await listRenewals(tab, params.page);

  return (
    <div>
      <PageHeader
        title="Renewals"
        description="Who to contact. WhatsApp opens with the message ready; you press Send."
      />

      <nav aria-label="Period" className="mb-4 flex flex-wrap gap-2">
        {RENEWAL_TABS.map((value) => (
          <Link
            key={value}
            href={value === "week" ? "/renewals" : `/renewals?tab=${value}`}
            prefetch={false}
            aria-current={value === tab ? "true" : undefined}
            className={cn(
              "sc-pressable inline-flex min-h-9 items-center rounded-lg border px-3 text-sm font-medium max-sm:min-h-11",
              value === tab
                ? "border-ink bg-ink text-surface"
                : "border-line bg-surface hover:bg-neutral-tint",
            )}
          >
            {TABS[value].label}
          </Link>
        ))}
      </nav>

      <Panel flush>
        {rows.length === 0 ? (
          <EmptyState>{TABS[tab].empty}</EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "Member" },
              { header: tab === "expired" ? "Ended" : "Ends" },
              { header: "Last reminded" },
              { header: "", end: true },
            ]}
            rows={rows.map((row) => {
              const number = toWhatsAppNumber(
                row.phone,
                settings.defaultCountryCode,
              );
              const reminded = row.remindedAt
                ? gymDate(row.remindedAt, settings.timezone)
                : null;
              return {
                key: row.id,
                clickable: true,
                cells: [
                  <span key="member">
                    <Link
                      href={`/members/${row.memberId}`}
                      prefetch={false}
                      className="sc-row-link block"
                    >
                      <span className="capitalize">{row.memberName}</span>
                    </Link>
                    <span className="block text-xs text-subtle">
                      <span className="capitalize">{row.planName}</span>
                    </span>
                  </span>,
                  <span key="ends">
                    <span className="block">{row.endDate}</span>
                    {tab === "expired" ? null : (
                      <span className="block text-xs text-subtle">
                        {daysLeftLabel(row.endDate, today)}
                      </span>
                    )}
                  </span>,
                  !reminded
                    ? "Never"
                    : reminded === today
                      ? "Opened today"
                      : `Opened ${reminded}`,
                  <span
                    key="actions"
                    className="relative z-10 inline-flex flex-wrap items-center justify-end gap-2"
                  >
                    {number ? (
                      <WhatsAppButton
                        subscriptionId={row.id}
                        memberName={row.memberName}
                        href={whatsappLink(
                          number,
                          renderReminder(settings.reminderTemplate, {
                            name: row.memberName,
                            plan: row.planName,
                            gym: settings.gymName,
                            date: longDate(row.endDate),
                          }),
                        )}
                      />
                    ) : (
                      <span className="text-xs whitespace-normal text-subtle">
                        {row.phone
                          ? "WhatsApp: check the phone number"
                          : "WhatsApp: no phone number"}
                      </span>
                    )}
                    <RenewDialog
                      small
                      subscriptionId={row.id}
                      memberName={row.memberName}
                      planName={row.planName}
                      priceCents={row.priceCents}
                      money={money}
                      newEndDate={renewalEnd(row, row.durationDays, today)}
                    />
                  </span>,
                ],
              };
            })}
          />
        )}
        <Pagination
          pathname="/renewals"
          params={params}
          page={page}
          pageSize={RENEWALS_PAGE_SIZE}
          total={total}
        />
      </Panel>
    </div>
  );
}

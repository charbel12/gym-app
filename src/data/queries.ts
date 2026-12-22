import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, lt, lte, notInArray, or, sql, gt, type SQL } from "drizzle-orm";
import { getOperationalDb } from "@/db";
import {
  charges,
  members,
  payments,
  plans,
  products,
  reminders,
  saleItems,
  sales,
  subscriptions,
  syncState,
  users,
} from "@/db/schema";
import { currentGymId, readSettingsRow } from "./context";
import {
  DEFAULT_TIMEZONE,
  addDays,
  gymDate,
  gymDayRange,
  gymToday,
} from "@/lib/dates";
import type { SubscriptionState } from "@/lib/membership";
import {
  DEFAULT_COUNTRY_CODE,
  DEFAULT_REMINDER_TEMPLATE,
} from "@/lib/reminder";
import { qAll, qGet } from "./exec";

const DEFAULT_SETTINGS = {
  id: 0,
  gymId: 1,
  gymName: "Spring Club",
  currency: "USD",
  usdToLbpRate: 89500,
  timezone: DEFAULT_TIMEZONE,
  sessionVersion: 0,
  coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
  reminderTemplate: DEFAULT_REMINDER_TEMPLATE,
  defaultCountryCode: DEFAULT_COUNTRY_CODE,
  adminPasswordHash: null as string | null,
  mode: "local" as const,
  updatedAt: "",
};

export const getSettings = cache(async function getSettings() {
  const row = await readSettingsRow();
  return row ?? DEFAULT_SETTINGS;
});

export const PAGE_SIZE = 50;

/** A 1-based page number within range, from an untrusted URL value. */
export function clampPage(
  page: number | string | undefined,
  total: number,
  size = PAGE_SIZE,
) {
  const last = Math.max(1, Math.ceil(total / size));
  const n = Math.floor(Number(page));
  return Number.isFinite(n) && n > 1 ? Math.min(n, last) : 1;
}

function likePattern(search: string) {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

/** Today on the gym's calendar. */
export async function getToday() {
  return gymToday((await getSettings()).timezone);
}

/** SQL for the same rule as `subscriptionState`. */
export function stateCondition(state: SubscriptionState, today: string) {
  if (state === "frozen" || state === "cancelled") {
    return eq(subscriptions.status, state);
  }
  return and(
    notInArray(subscriptions.status, ["frozen", "cancelled"]),
    state === "active"
      ? gte(subscriptions.endDate, today)
      : lt(subscriptions.endDate, today),
  );
}

export const MEMBER_FILTERS = [
  "all",
  "active",
  "expiring",
  "expired",
  "frozen",
  "none",
  "owes",
] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];

/** SQL for the same rules as `memberState`. */
function memberCondition(filter: MemberFilter, today: string) {
  const own = (condition: SQL | undefined) =>
    sql`exists (select 1 from ${subscriptions} where ${subscriptions.memberId} = ${members.id} and ${condition})`;
  const valid = own(stateCondition("active", today));
  const paused = sql`(${members.status} = 'paused' or ${own(stateCondition("frozen", today))})`;
  switch (filter) {
    case "active":
      return and(sql`not ${paused}`, valid);
    case "expiring":
      return and(
        sql`not ${paused}`,
        valid,
        sql`not ${own(
          and(
            stateCondition("active", today),
            gt(subscriptions.endDate, addDays(today, 7)),
          ),
        )}`,
      );
    case "frozen":
      return paused;
    case "owes":
      return sql`(select coalesce(sum(amount_cents), 0) from charges where charges.member_id = ${members.id})
        > (select coalesce(sum(amount_cents), 0) from payments where payments.member_id = ${members.id})`;
    case "expired":
      return and(
        sql`not ${paused}`,
        sql`not ${valid}`,
        own(stateCondition("expired", today)),
      );
    case "none":
      return and(
        sql`not ${paused}`,
        sql`not ${valid}`,
        sql`not ${own(stateCondition("expired", today))}`,
      );
    default:
      return undefined;
  }
}

/** How many members each filter would show. */
export async function countMembersByFilter() {
  const db = await getOperationalDb();
  const today = await getToday();
  const counts = {} as Record<MemberFilter, number>;
  for (const filter of MEMBER_FILTERS) {
    const row = await qGet(
      db
        .select({ c: sql<number>`count(*)` })
        .from(members)
        .where(
          and(
            eq(members.gymId, currentGymId()),
            memberCondition(filter, today),
          ),
        ),
    );
    counts[filter] = row?.c ?? 0;
  }
  return counts;
}

export async function listMembers(
  search?: string,
  page?: number | string,
  filter: MemberFilter = "all",
) {
  const today = await getToday();
  const db = await getOperationalDb();
  const term = search?.trim();
  const pattern = term ? likePattern(term) : "";
  const where = and(
    eq(members.gymId, currentGymId()),
    memberCondition(filter, today),
    term
      ? or(
          sql`${members.fullName} like ${pattern} escape '\\'`,
          sql`${members.email} like ${pattern} escape '\\'`,
          sql`${members.phone} like ${pattern} escape '\\'`,
        )
      : undefined,
  );
  const total =
    (
      await qGet(
        db.select({ c: sql<number>`count(*)` }).from(members).where(where),
      )
    )?.c ?? 0;
  const current = clampPage(page, total);
  const rows = await qAll(
    db
      .select()
      .from(members)
      .where(where)
      .orderBy(asc(members.fullName), asc(members.id))
      .limit(PAGE_SIZE)
      .offset((current - 1) * PAGE_SIZE),
  );
  return { rows, total, page: current };
}

export async function getMember(id: number) {
  const db = await getOperationalDb();
  return qGet(
    db
      .select()
      .from(members)
      .where(and(eq(members.id, id), eq(members.gymId, currentGymId()))),
  );
}

export async function getMemberSubscriptions(memberIds: number[]) {
  if (!memberIds.length) return [];
  const db = await getOperationalDb();
  return qAll(
    db
      .select({
        id: subscriptions.id,
        memberId: subscriptions.memberId,
        status: subscriptions.status,
        startDate: subscriptions.startDate,
        endDate: subscriptions.endDate,
        frozenAt: subscriptions.frozenAt,
        planName: plans.name,
        planPriceCents: plans.priceCents,
        planDurationDays: plans.durationDays,
        planId: plans.id,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(
        and(
          inArray(subscriptions.memberId, memberIds),
          eq(subscriptions.gymId, currentGymId()),
        ),
      )
      .orderBy(desc(subscriptions.createdAt)),
  );
}

export async function getMemberDetail(id: number, paymentLimit = PAGE_SIZE) {
  const member = await getMember(id);
  if (!member) return null;
  const db = await getOperationalDb();
  const gymId = currentGymId();

  const subs = await getMemberSubscriptions([id]);
  const where = and(eq(payments.memberId, id), eq(payments.gymId, gymId));
  const paymentCount =
    (
      await qGet(
        db.select({ c: sql<number>`count(*)` }).from(payments).where(where),
      )
    )?.c ?? 0;
  const pays = await qAll(
    db
      .select()
      .from(payments)
      .where(where)
      .orderBy(desc(payments.paidAt), desc(payments.id))
      .limit(paymentLimit),
  );

  const chargeWhere = and(
    eq(charges.memberId, id),
    eq(charges.gymId, gymId),
  );
  const chargeCount =
    (
      await qGet(
        db.select({ c: sql<number>`count(*)` }).from(charges).where(chargeWhere),
      )
    )?.c ?? 0;
  const asked = await qAll(
    db
      .select()
      .from(charges)
      .where(chargeWhere)
      .orderBy(desc(charges.chargedAt), desc(charges.id))
      .limit(paymentLimit),
  );
  // One list of both, newest first; a charge sits under its own payment.
  const timeline = [
    ...pays.map((p) => ({
      key: `payment-${p.id}`,
      kind: "payment" as const,
      at: p.paidAt,
      note: p.note,
      amountCents: p.amountCents,
      method: p.method,
      tenderedCurrency: p.tenderedCurrency,
      tenderedAmount: p.tenderedAmount,
    })),
    ...asked.map((c) => ({
      key: `charge-${c.id}`,
      kind: "charge" as const,
      at: c.chargedAt,
      note: c.note,
      amountCents: c.amountCents,
      method: null,
      tenderedCurrency: null,
      tenderedAmount: null,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at) || b.kind.localeCompare(a.kind))
    .slice(0, paymentLimit);
  const balances = await getBalances([id]);

  return {
    member,
    subscriptions: subs,
    timeline,
    timelineCount: paymentCount + chargeCount,
    balanceCents: balances.get(id) ?? 0,
  };
}

/** What each of these members owes; negative means credit. */
export async function getBalances(memberIds: number[]) {
  const balances = new Map<number, number>();
  if (!memberIds.length) return balances;
  const db = await getOperationalDb();
  for (const [table, sign] of [
    [charges, 1],
    [payments, -1],
  ] as const) {
    const rows = await qAll(
      db
        .select({
          memberId: table.memberId,
          total: sql<number>`sum(${table.amountCents})`,
        })
        .from(table)
        .where(inArray(table.memberId, memberIds))
        .groupBy(table.memberId),
    );
    for (const row of rows) {
      balances.set(
        row.memberId,
        (balances.get(row.memberId) ?? 0) + sign * row.total,
      );
    }
  }
  return balances;
}

/** The sum of what members owe; one member's credit does not reduce it. */
export async function getTotalOwed() {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const row = await qGet(
    db
      .select({ owed: sql<number>`coalesce(sum(balance), 0)` })
      .from(
        sql`(select sum(cents) as balance from (
          select member_id, amount_cents as cents from charges where gym_id = ${gymId}
          union all
          select member_id, -amount_cents from payments where gym_id = ${gymId}
        ) group by member_id having sum(cents) > 0)`,
      ),
  );
  return row?.owed ?? 0;
}

export async function listPlans(activeOnly = false) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  if (activeOnly) {
    return qAll(
      db
        .select()
        .from(plans)
        .where(and(eq(plans.active, true), eq(plans.gymId, gymId)))
        .orderBy(asc(plans.priceCents)),
    );
  }
  return qAll(
    db
      .select()
      .from(plans)
      .where(eq(plans.gymId, gymId))
      .orderBy(asc(plans.priceCents)),
  );
}

/** Active and frozen subscriptions, or only those ending within 7 days. */
export async function listLiveSubscriptions(
  options: { page?: number | string; expiringOnly?: boolean } = {},
) {
  const db = await getOperationalDb();
  const today = await getToday();
  const where = and(
    eq(subscriptions.gymId, currentGymId()),
    options.expiringOnly
      ? and(
          stateCondition("active", today),
          lte(subscriptions.endDate, addDays(today, 7)),
        )
      : or(
          stateCondition("active", today),
          stateCondition("frozen", today),
        ),
  );
  const total =
    (
      await qGet(
        db.select({ c: sql<number>`count(*)` }).from(subscriptions).where(where),
      )
    )?.c ?? 0;
  const page = clampPage(options.page, total);
  const rows = await qAll(
    db
      .select({
        id: subscriptions.id,
        status: subscriptions.status,
        startDate: subscriptions.startDate,
        endDate: subscriptions.endDate,
        memberId: members.id,
        memberName: members.fullName,
        planName: plans.name,
      })
      .from(subscriptions)
      .innerJoin(members, eq(subscriptions.memberId, members.id))
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(where)
      .orderBy(
        options.expiringOnly
          ? asc(subscriptions.endDate)
          : desc(subscriptions.createdAt),
        desc(subscriptions.id),
      )
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
  );
  return { rows, total, page };
}

export async function listProducts() {
  const db = await getOperationalDb();
  return qAll(
    db
      .select()
      .from(products)
      .where(and(eq(products.active, true), eq(products.gymId, currentGymId())))
      .orderBy(asc(products.name)),
  );
}

export async function listAllProducts() {
  const db = await getOperationalDb();
  return qAll(
    db
      .select()
      .from(products)
      .where(eq(products.gymId, currentGymId()))
      .orderBy(asc(products.name)),
  );
}

export async function getDashboard() {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const today = gymToday(timezone);
  const { start, end } = gymDayRange(today, timezone);
  const weekStart = gymDayRange(addDays(today, -6), timezone).start;
  const activeToday = and(
    eq(subscriptions.gymId, gymId),
    stateCondition("active", today),
  );

  const activeMembers =
    (
      await qGet(
        db
          .select({ c: sql<number>`count(distinct ${subscriptions.memberId})` })
          .from(subscriptions)
          .where(activeToday),
      )
    )?.c ?? 0;

  const expiringWhere = and(
    activeToday,
    lte(subscriptions.endDate, addDays(today, 7)),
  );
  const expiringCount =
    (
      await qGet(
        db
          .select({ c: sql<number>`count(*)` })
          .from(subscriptions)
          .where(expiringWhere),
      )
    )?.c ?? 0;
  const expiring = await qAll(
    db
      .select({
        id: subscriptions.id,
        endDate: subscriptions.endDate,
        memberId: members.id,
        memberName: members.fullName,
        planName: plans.name,
        status: subscriptions.status,
        priceCents: plans.priceCents,
        durationDays: plans.durationDays,
      })
      .from(subscriptions)
      .innerJoin(members, eq(subscriptions.memberId, members.id))
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(expiringWhere)
      .orderBy(asc(subscriptions.endDate), asc(subscriptions.id))
      .limit(10),
  );

  // Ended in the last week by members who have not renewed since.
  const expiredRecently = await qAll(
    db
      .select({
        id: subscriptions.id,
        endDate: subscriptions.endDate,
        status: subscriptions.status,
        memberId: members.id,
        memberName: members.fullName,
        planName: plans.name,
        priceCents: plans.priceCents,
        durationDays: plans.durationDays,
      })
      .from(subscriptions)
      .innerJoin(members, eq(subscriptions.memberId, members.id))
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(
        and(
          eq(subscriptions.gymId, gymId),
          stateCondition("expired", today),
          gte(subscriptions.endDate, addDays(today, -7)),
          memberCondition("expired", today),
        ),
      )
      .orderBy(desc(subscriptions.endDate), asc(subscriptions.id))
      .limit(10),
  );

  const lowStock = await qAll(
    db
      .select()
      .from(products)
      .where(
        and(
          eq(products.gymId, gymId),
          eq(products.active, true),
          sql`${products.quantityOnHand} <= ${products.lowStockThreshold}`,
        ),
      ),
  );

  // The last seven gym days, grouped here because SQL only knows UTC days.
  const paid = await qAll(
    db
      .select({ at: payments.paidAt, cents: payments.amountCents })
      .from(payments)
      .where(
        and(
          eq(payments.gymId, gymId),
          gte(payments.paidAt, weekStart),
          lt(payments.paidAt, end),
        ),
      ),
  );
  const sold = await qAll(
    db
      .select({ at: sales.soldAt, cents: sales.totalCents })
      .from(sales)
      .where(
        and(
          eq(sales.gymId, gymId),
          gte(sales.soldAt, weekStart),
          lt(sales.soldAt, end),
        ),
      ),
  );
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: addDays(today, i - 6),
    membership: 0,
    retail: 0,
  }));
  const byDate = new Map(days.map((d) => [d.date, d]));
  let membershipIncomeToday = 0;
  let retailIncomeToday = 0;
  for (const row of paid) {
    const day = byDate.get(gymDate(row.at, timezone));
    if (day) day.membership += row.cents;
    if (row.at >= start) membershipIncomeToday += row.cents;
  }
  for (const row of sold) {
    const day = byDate.get(gymDate(row.at, timezone));
    if (day) day.retail += row.cents;
    if (row.at >= start) retailIncomeToday += row.cents;
  }

  return {
    activeMembers,
    expiring,
    expiringCount,
    expiredRecently,
    today,
    todayIncome: membershipIncomeToday + retailIncomeToday,
    membershipIncomeToday,
    retailIncomeToday,
    lowStock,
    days,
  };
}

type LedgerRow = {
  kind: "p" | "s";
  id: number;
  date: string;
  amountCents: number;
  method: string;
  note: string | null;
  memberName: string | null;
};

/** Totals cover the whole range; `entries` is one page of the ledger. */
export async function getRevenue(
  from: string,
  to: string,
  page?: number | string,
) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const start = gymDayRange(from, timezone).start;
  const end = gymDayRange(to, timezone).end;

  const paymentWhere = and(
    eq(payments.gymId, gymId),
    gte(payments.paidAt, start),
    lt(payments.paidAt, end),
  );
  const saleWhere = and(
    eq(sales.gymId, gymId),
    gte(sales.soldAt, start),
    lt(sales.soldAt, end),
  );

  const membership = await qGet(
    db
      .select({
        total: sql<number>`coalesce(sum(${payments.amountCents}), 0)`,
        count: sql<number>`count(*)`,
      })
      .from(payments)
      .where(paymentWhere),
  );
  const retail = await qGet(
    db
      .select({
        total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
        count: sql<number>`count(*)`,
      })
      .from(sales)
      .where(saleWhere),
  );
  const count = (membership?.count ?? 0) + (retail?.count ?? 0);
  const current = clampPage(page, count);

  const ledger = (await db.all(sql`
    SELECT 'p' AS kind, ${payments.id} AS id, ${payments.paidAt} AS date,
      ${payments.amountCents} AS amountCents, ${payments.method} AS method,
      ${payments.note} AS note, ${members.fullName} AS memberName
    FROM ${payments}
    INNER JOIN ${members} ON ${payments.memberId} = ${members.id}
    WHERE ${paymentWhere}
    UNION ALL
    SELECT 's', ${sales.id}, ${sales.soldAt}, ${sales.totalCents},
      ${sales.method}, ${sales.note}, NULL
    FROM ${sales}
    WHERE ${saleWhere}
    ORDER BY date DESC, id DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(current - 1) * PAGE_SIZE}
  `)) as LedgerRow[];

  const saleIds = ledger.filter((r) => r.kind === "s").map((r) => r.id);
  const itemsBySale = new Map<number, string>();
  if (saleIds.length) {
    const items = await qAll(
      db
        .select({
          saleId: saleItems.saleId,
          name: products.name,
          quantity: saleItems.quantity,
        })
        .from(saleItems)
        .innerJoin(products, eq(saleItems.productId, products.id))
        .where(
          and(eq(saleItems.gymId, gymId), inArray(saleItems.saleId, saleIds)),
        ),
    );
    for (const item of items) {
      const prev = itemsBySale.get(item.saleId);
      const bit = `${item.name} ×${item.quantity}`;
      itemsBySale.set(item.saleId, prev ? `${prev}, ${bit}` : bit);
    }
  }

  const entries = ledger.map((r) => ({
    id: `${r.kind}-${r.id}`,
    date: gymDate(r.date, timezone),
    source: r.kind === "p" ? ("Membership" as const) : ("Retail" as const),
    description:
      r.kind === "p"
        ? `${r.memberName}${r.note ? ` · ${r.note}` : ""}`
        : itemsBySale.get(r.id) || r.note || "Retail sale",
    amountCents: r.amountCents,
    method: r.method,
  }));

  const membershipTotal = membership?.total ?? 0;
  const retailTotal = retail?.total ?? 0;

  return {
    entries,
    count,
    page: current,
    membershipTotal,
    retailTotal,
    total: membershipTotal + retailTotal,
  };
}

export async function getSyncStateRow() {
  const db = await getOperationalDb();
  return qGet(
    db.select().from(syncState).where(eq(syncState.gymId, currentGymId())),
  );
}

export async function listUsers() {
  const db = await getOperationalDb();
  return qAll(
    db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.gymId, currentGymId()))
      .orderBy(asc(users.email)),
  );
}

/** Income between two gym dates, for comparing one period with another. */
export async function getIncomeTotal(from: string, to: string) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const start = gymDayRange(from, timezone).start;
  const end = gymDayRange(to, timezone).end;
  const paid = await qGet(
    db
      .select({ c: sql<number>`coalesce(sum(${payments.amountCents}), 0)` })
      .from(payments)
      .where(
        and(
          eq(payments.gymId, gymId),
          gte(payments.paidAt, start),
          lt(payments.paidAt, end),
        ),
      ),
  );
  const sold = await qGet(
    db
      .select({ c: sql<number>`coalesce(sum(${sales.totalCents}), 0)` })
      .from(sales)
      .where(
        and(
          eq(sales.gymId, gymId),
          gte(sales.soldAt, start),
          lt(sales.soldAt, end),
        ),
      ),
  );
  return (paid?.c ?? 0) + (sold?.c ?? 0);
}

/** Each row carries its message and two actions, so fewer fit on a page. */
export const RENEWALS_PAGE_SIZE = 25;

export const RENEWAL_TABS = ["week", "month", "expired"] as const;
export type RenewalTab = (typeof RENEWAL_TABS)[number];

/**
 * Who to contact. Members who already have something that lasts longer, or is
 * still valid, are left out, so a renewal removes the row at once.
 */
function renewalCondition(tab: RenewalTab, today: string) {
  const gymId = currentGymId();
  const covered = (until: SQL) => sql`not exists (
    select 1 from subscriptions other
    where other.member_id = ${subscriptions.memberId}
      and other.id <> ${subscriptions.id}
      and (other.status = 'frozen' or (other.status = 'active' and ${until}))
  )`;
  // Of two that end together, only one is listed.
  const longer = sql`other.end_date > ${subscriptions.endDate}
    or (other.end_date = ${subscriptions.endDate} and other.id > ${subscriptions.id})`;
  if (tab === "expired") {
    return and(
      eq(subscriptions.gymId, gymId),
      stateCondition("expired", today),
      gte(subscriptions.endDate, addDays(today, -30)),
      covered(sql`(other.end_date >= ${today} or ${longer})`),
    );
  }
  return and(
    eq(subscriptions.gymId, gymId),
    stateCondition("active", today),
    lte(subscriptions.endDate, addDays(today, tab === "week" ? 7 : 30)),
    covered(sql`(${longer})`),
  );
}

export async function listRenewals(tab: RenewalTab, pageRaw?: string) {
  const db = await getOperationalDb();
  const today = await getToday();
  const where = renewalCondition(tab, today);
  const total =
    (
      await qGet(
        db
          .select({ c: sql<number>`count(*)` })
          .from(subscriptions)
          .where(where),
      )
    )?.c ?? 0;
  const page = clampPage(pageRaw, total, RENEWALS_PAGE_SIZE);
  const rows = await qAll(
    db
      .select({
        id: subscriptions.id,
        status: subscriptions.status,
        endDate: subscriptions.endDate,
        memberId: members.id,
        memberName: members.fullName,
        phone: members.phone,
        planName: plans.name,
        priceCents: plans.priceCents,
        durationDays: plans.durationDays,
      })
      .from(subscriptions)
      .innerJoin(members, eq(subscriptions.memberId, members.id))
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(where)
      // Soonest first; the most recently lapsed first.
      .orderBy(
        tab === "expired"
          ? desc(subscriptions.endDate)
          : asc(subscriptions.endDate),
        asc(subscriptions.id),
      )
      .limit(RENEWALS_PAGE_SIZE)
      .offset((page - 1) * RENEWALS_PAGE_SIZE),
  );
  const last = rows.length
    ? await qAll(
        db
          .select({
            subscriptionId: reminders.subscriptionId,
            at: sql<string>`max(${reminders.createdAt})`,
          })
          .from(reminders)
          .where(
            inArray(
              reminders.subscriptionId,
              rows.map((r) => r.id),
            ),
          )
          .groupBy(reminders.subscriptionId),
      )
    : [];
  const reminded = new Map(last.map((r) => [r.subscriptionId, r.at]));
  return {
    rows: rows.map((r) => ({ ...r, remindedAt: reminded.get(r.id) ?? null })),
    total,
    page,
  };
}

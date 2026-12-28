import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, lt, lte, notInArray, or, sql, gt, type SQL,
  isNull,
} from "drizzle-orm";
import { getOperationalDb } from "@/db";
import {
  bookings,
  classSessions,
  classTypes,
  coaches,
  dayClosings,
  auditLog,
  charges,
  expenses,
  refundItems,
  refunds,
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
import { cashDay } from "./cash";
import { creditsUsed } from "./credits";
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

export function likePattern(search: string) {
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
export function memberCondition(filter: MemberFilter, today: string) {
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
      // Totalled once for everyone, not once per member.
      return sql`${members.id} in (select member_id from (
        select member_id, amount_cents as cents from charges
        union all select member_id, -amount_cents from payments
        union all select member_id, amount_cents from refunds where member_id is not null
      ) group by member_id having sum(cents) > 0)`;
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
  const gymId = currentGymId();
  const flag = (condition: SQL | undefined) =>
    sql`coalesce(max(case when ${condition} then 1 else 0 end), 0)`;
  // One pass over the subscriptions, then the same rules as `memberCondition`.
  const [row] = (await db.all(sql`
    select count(*) as "all",
      coalesce(sum(not paused and valid), 0) as active,
      coalesce(sum(not paused and valid and not later), 0) as expiring,
      coalesce(sum(not paused and not valid and lapsed), 0) as expired,
      coalesce(sum(paused), 0) as frozen,
      coalesce(sum(not paused and not valid and not lapsed), 0) as none
    from (
      select
        (${members.status} = 'paused' or ${flag(stateCondition("frozen", today))}) as paused,
        ${flag(stateCondition("active", today))} as valid,
        ${flag(and(stateCondition("active", today), gt(subscriptions.endDate, addDays(today, 7))))} as later,
        ${flag(stateCondition("expired", today))} as lapsed
      from ${members}
      left join ${subscriptions} on ${subscriptions.memberId} = ${members.id}
      where ${members.gymId} = ${gymId}
      group by ${members.id}
    )
  `)) as Omit<Record<MemberFilter, number>, "owes">[];
  const owes = await qGet(
    db
      .select({ c: sql<number>`count(*)` })
      .from(members)
      .where(and(eq(members.gymId, gymId), memberCondition("owes", today))),
  );
  return { ...row, owes: owes?.c ?? 0 } as Record<MemberFilter, number>;
}

export const MEMBER_SORTS = ["name", "name-desc", "ends", "ends-desc"] as const;
export type MemberSort = (typeof MEMBER_SORTS)[number];

/** When a member's latest subscription ends; members without one sort last. */
const latestEnd = sql`(select max(end_date) from subscriptions where subscriptions.member_id = members.id and subscriptions.status != 'cancelled')`;

function memberOrder(sort: MemberSort) {
  const byName = [asc(members.fullName), asc(members.id)];
  if (sort === "name-desc") return [desc(members.fullName), desc(members.id)];
  if (sort === "ends") return [sql`${latestEnd} is null`, asc(latestEnd), ...byName];
  if (sort === "ends-desc") return [sql`${latestEnd} is null`, desc(latestEnd), ...byName];
  return byName;
}

export async function listMembers(
  search?: string,
  page?: number | string,
  filter: MemberFilter = "all",
  sort: MemberSort = "name",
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
      .orderBy(...memberOrder(sort))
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
        creditsTotal: subscriptions.creditsTotal,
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
  const returned = await qAll(
    db
      .select()
      .from(refunds)
      .where(and(eq(refunds.memberId, id), eq(refunds.gymId, gymId)))
      .orderBy(desc(refunds.refundedAt)),
  );
  const refunded = new Map<number, number>();
  for (const r of returned) {
    refunded.set(r.sourceId, (refunded.get(r.sourceId) ?? 0) + r.amountCents);
  }
  // One list of all, newest first; a charge sits under its own payment.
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
      paymentId: p.id,
      /** How much of it can still be refunded. */
      refundableCents: p.amountCents - (refunded.get(p.id) ?? 0),
      hasSubscription: p.subscriptionId !== null,
    })),
    ...returned.map((r) => ({
      key: `refund-${r.id}`,
      kind: "refund" as const,
      at: r.refundedAt,
      note: r.reason,
      amountCents: r.amountCents,
      method: r.method,
      tenderedCurrency: r.tenderedCurrency,
      tenderedAmount: r.tenderedAmount,
      paymentId: null,
      refundableCents: 0,
      hasSubscription: false,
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
      paymentId: null,
      refundableCents: 0,
      hasSubscription: false,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at) || b.kind.localeCompare(a.kind))
    .slice(0, paymentLimit);
  const balances = await getBalances([id]);

  return {
    member,
    subscriptions: subs,
    timeline,
    timelineCount: paymentCount + chargeCount + returned.length,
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
    [refunds, 1],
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
      if (row.memberId === null) continue;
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
          union all
          select member_id, amount_cents from refunds where gym_id = ${gymId} and member_id is not null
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

/** The dashboard's second half: who is new, what sells and who owes. */
export async function getDashboardInsights() {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const today = gymToday(timezone);
  const monthStart = gymDayRange(`${today.slice(0, 7)}-01`, timezone).start;

  const joined = await qGet(
    db
      .select({ n: sql<number>`count(*)` })
      .from(members)
      .where(and(eq(members.gymId, gymId), gte(members.createdAt, monthStart))),
  );
  const newest = await qAll(
    db
      .select({
        id: members.id,
        name: members.fullName,
        createdAt: members.createdAt,
      })
      .from(members)
      .where(eq(members.gymId, gymId))
      .orderBy(desc(members.createdAt), desc(members.id))
      .limit(5),
  );
  const byPlan = await qAll(
    db
      .select({
        id: plans.id,
        name: plans.name,
        members: sql<number>`count(distinct ${subscriptions.memberId})`,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(
        and(
          eq(subscriptions.gymId, gymId),
          stateCondition("active", today),
        ),
      )
      .groupBy(plans.id)
      .orderBy(desc(sql`count(distinct ${subscriptions.memberId})`)),
  );
  const topProducts = await qAll(
    db
      .select({
        id: products.id,
        name: products.name,
        units: sql<number>`sum(${saleItems.quantity})`,
        cents: sql<number>`sum(${saleItems.lineTotalCents})`,
      })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .innerJoin(products, eq(saleItems.productId, products.id))
      .where(and(eq(sales.gymId, gymId), gte(sales.soldAt, monthStart)))
      .groupBy(products.id)
      .orderBy(desc(sql`sum(${saleItems.quantity})`))
      .limit(5),
  );
  const owing = await qAll(
    db
      .select({
        id: members.id,
        name: members.fullName,
        cents: sql<number>`owed.balance`,
      })
      .from(members)
      .innerJoin(
        sql`(select member_id, sum(cents) as balance from (
          select member_id, amount_cents as cents from charges where gym_id = ${gymId}
          union all
          select member_id, -amount_cents from payments where gym_id = ${gymId}
          union all
          select member_id, amount_cents from refunds where gym_id = ${gymId} and member_id is not null
        ) group by member_id having sum(cents) > 0) as owed`,
        sql`owed.member_id = ${members.id}`,
      )
      .orderBy(desc(sql`owed.balance`))
      .limit(5),
  );

  return { joinedThisMonth: joined?.n ?? 0, newest, byPlan, topProducts, owing };
}

type LedgerRow = {
  kind: "p" | "s" | "r";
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
  const refundWhere = and(
    eq(refunds.gymId, gymId),
    gte(refunds.refundedAt, start),
    lt(refunds.refundedAt, end),
  );
  const returned = await qGet(
    db
      .select({
        total: sql<number>`coalesce(sum(${refunds.amountCents}), 0)`,
        count: sql<number>`count(*)`,
      })
      .from(refunds)
      .where(refundWhere),
  );
  const spent = await qGet(
    db
      .select({
        total: sql<number>`coalesce(sum(${expenses.amountCents}), 0)`,
      })
      .from(expenses)
      .where(
        and(
          eq(expenses.gymId, gymId),
          gte(expenses.spentAt, start),
          lt(expenses.spentAt, end),
          sql`${expenses.voidedAt} is null`,
        ),
      ),
  );
  const count =
    (membership?.count ?? 0) + (retail?.count ?? 0) + (returned?.count ?? 0);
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
    UNION ALL
    SELECT 'r', ${refunds.id}, ${refunds.refundedAt}, -${refunds.amountCents},
      ${refunds.method}, ${refunds.reason}, NULL
    FROM ${refunds}
    WHERE ${refundWhere}
    ORDER BY date DESC, id DESC
    LIMIT ${PAGE_SIZE} OFFSET ${(current - 1) * PAGE_SIZE}
  `)) as LedgerRow[];

  const saleIds = ledger.filter((r) => r.kind === "s").map((r) => r.id);
  const itemsBySale = new Map<number, string>();
  const refundable = new Map<
    number,
    { saleItemId: number; name: string; left: number; unitCents: number }[]
  >();
  if (saleIds.length) {
    const items = await qAll(
      db
        .select({
          id: saleItems.id,
          saleId: saleItems.saleId,
          name: products.name,
          quantity: saleItems.quantity,
          unitCents: saleItems.unitPriceCents,
          refunded: sql<number>`coalesce((select sum(quantity) from refund_items where refund_items.sale_item_id = ${saleItems.id}), 0)`,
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
      if (item.quantity > item.refunded) {
        refundable.set(item.saleId, [
          ...(refundable.get(item.saleId) ?? []),
          {
            saleItemId: item.id,
            name: item.name,
            left: item.quantity - item.refunded,
            unitCents: item.unitCents,
          },
        ]);
      }
    }
  }

  const entries = ledger.map((r) => ({
    id: `${r.kind}-${r.id}`,
    date: gymDate(r.date, timezone),
    source:
      r.kind === "p"
        ? ("Membership" as const)
        : r.kind === "s"
          ? ("Retail" as const)
          : ("Refund" as const),
    description:
      r.kind === "p"
        ? `${r.memberName}${r.note ? ` · ${r.note}` : ""}`
        : r.kind === "s"
          ? itemsBySale.get(r.id) || r.note || "Retail sale"
          : (r.note ?? "Refund"),
    /** For a sale: what can still be refunded from it. */
    sale:
      r.kind === "s" && refundable.has(r.id)
        ? {
            id: r.id,
            soldOn: gymDate(r.date, timezone),
            method: r.method,
            items: refundable.get(r.id)!,
          }
        : null,
    amountCents: r.amountCents,
    method: r.method,
    receipt:
      r.kind === "p"
        ? `/receipts/payment/${r.id}`
        : r.kind === "s"
          ? `/receipts/sale/${r.id}`
          : null,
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
    refundTotal: returned?.total ?? 0,
    expenseTotal: spent?.total ?? 0,
    net:
      membershipTotal +
      retailTotal -
      (returned?.total ?? 0) -
      (spent?.total ?? 0),
    profit: await getRetailProfit(start, end),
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

/** When a WhatsApp reminder was last opened, per subscription. */
export async function getLastReminders(subscriptionIds: number[]) {
  if (!subscriptionIds.length) return new Map<number, string>();
  const db = await getOperationalDb();
  const last = await qAll(
    db
      .select({
        subscriptionId: reminders.subscriptionId,
        at: sql<string>`max(${reminders.createdAt})`,
      })
      .from(reminders)
      .where(inArray(reminders.subscriptionId, subscriptionIds))
      .groupBy(reminders.subscriptionId),
  );
  return new Map(last.map((r) => [r.subscriptionId, r.at]));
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
  const reminded = await getLastReminders(rows.map((r) => r.id));
  return {
    rows: rows.map((r) => ({ ...r, remindedAt: reminded.get(r.id) ?? null })),
    total,
    page,
  };
}

/**
 * Profit on goods whose cost is known. Refunds count in the period they were
 * made: goods back in stock give up the margin, others the whole price.
 */
async function getRetailProfit(start: string, end: string) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const sold = await qGet(
    db
      .select({
        profit: sql<number>`coalesce(sum(case when ${saleItems.unitCostCents} is not null then ${saleItems.lineTotalCents} - ${saleItems.unitCostCents} * ${saleItems.quantity} end), 0)`,
        unknown: sql<number>`coalesce(sum(case when ${saleItems.unitCostCents} is null then ${saleItems.quantity} else 0 end), 0)`,
      })
      .from(saleItems)
      .innerJoin(sales, eq(saleItems.saleId, sales.id))
      .where(
        and(
          eq(sales.gymId, gymId),
          gte(sales.soldAt, start),
          lt(sales.soldAt, end),
        ),
      ),
  );
  const back = await qGet(
    db
      .select({
        lost: sql<number>`coalesce(sum(case when ${saleItems.unitCostCents} is null then 0
          when ${refundItems.restocked} then (${saleItems.unitPriceCents} - ${saleItems.unitCostCents}) * ${refundItems.quantity}
          else ${saleItems.unitPriceCents} * ${refundItems.quantity} end), 0)`,
      })
      .from(refundItems)
      .innerJoin(refunds, eq(refundItems.refundId, refunds.id))
      .innerJoin(saleItems, eq(refundItems.saleItemId, saleItems.id))
      .where(
        and(
          eq(refunds.gymId, gymId),
          gte(refunds.refundedAt, start),
          lt(refunds.refundedAt, end),
        ),
      ),
  );
  return {
    cents: (sold?.profit ?? 0) - (back?.lost ?? 0),
    unknownItems: sold?.unknown ?? 0,
  };
}

export async function listExpenses(options: {
  from: string;
  to: string;
  category?: string;
  page?: string;
}) {
  const db = await getOperationalDb();
  const { timezone } = await getSettings();
  const where = and(
    eq(expenses.gymId, currentGymId()),
    gte(expenses.spentAt, gymDayRange(options.from, timezone).start),
    lt(expenses.spentAt, gymDayRange(options.to, timezone).end),
    options.category ? eq(expenses.category, options.category) : undefined,
  );
  const totals = await qGet(
    db
      .select({
        count: sql<number>`count(*)`,
        total: sql<number>`coalesce(sum(case when ${expenses.voidedAt} is null then ${expenses.amountCents} else 0 end), 0)`,
      })
      .from(expenses)
      .where(where),
  );
  const count = totals?.count ?? 0;
  const page = clampPage(options.page, count);
  const rows = await qAll(
    db
      .select()
      .from(expenses)
      .where(where)
      .orderBy(desc(expenses.spentAt), desc(expenses.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
  );
  return {
    rows: rows.map((r) => ({ ...r, date: gymDate(r.spentAt, timezone) })),
    count,
    page,
    total: totals?.total ?? 0,
  };
}

export async function listActivity(options: {
  person?: string;
  action?: string;
  date?: string;
  page?: string;
}) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const day = options.date ? gymDayRange(options.date, timezone) : null;
  const where = and(
    eq(auditLog.gymId, gymId),
    options.person ? eq(auditLog.actorEmail, options.person) : undefined,
    options.action ? eq(auditLog.action, options.action) : undefined,
    day ? gte(auditLog.createdAt, day.start) : undefined,
    day ? lt(auditLog.createdAt, day.end) : undefined,
  );
  const count =
    (
      await qGet(
        db.select({ c: sql<number>`count(*)` }).from(auditLog).where(where),
      )
    )?.c ?? 0;
  const page = clampPage(options.page, count);
  const rows = await qAll(
    db
      .select()
      .from(auditLog)
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
  );
  // Jumps from each value to the next in the index. `distinct` would read the
  // whole log, which only ever grows.
  const distinct = async (column: "actor_email" | "action") => {
    const name = sql.raw(column);
    const next = (after?: SQL) =>
      sql`select min(${name}) from audit_log where gym_id = ${gymId}${after ?? sql``}`;
    const found = (await db.all(sql`
      with recursive t(value) as (
        ${next()}
        union all
        select (${next(sql` and ${name} > t.value`)}) from t where t.value is not null
      )
      select value from t where value is not null
    `)) as { value: string }[];
    return found.map((r) => r.value);
  };
  return {
    rows,
    count,
    page,
    people: await distinct("actor_email"),
    actions: await distinct("action"),
  };
}

/** A closing with what the records say now, which late entries can change. */
async function liveClosing(row: typeof dayClosings.$inferSelect) {
  const db = await getOperationalDb();
  const { timezone } = await getSettings();
  const day = await cashDay(db, currentGymId(), row.businessDate, timezone);
  const expectedUsdCents = row.openingUsdCents + day.usd;
  const expectedLbp = row.openingLbp + day.lbp;
  return {
    ...row,
    day,
    differenceUsdCents: row.countedUsdCents - expectedUsdCents,
    differenceLbp: row.countedLbp - expectedLbp,
    changed:
      expectedUsdCents !== row.expectedUsdCents ||
      expectedLbp !== row.expectedLbp,
  };
}

export async function getClosingDay(date: string) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const row = await qGet(
    db
      .select()
      .from(dayClosings)
      .where(
        and(eq(dayClosings.gymId, gymId), eq(dayClosings.businessDate, date)),
      ),
  );
  // Yesterday's count, or the last one before this day, opens the drawer.
  const before = await qGet(
    db
      .select()
      .from(dayClosings)
      .where(
        and(eq(dayClosings.gymId, gymId), lt(dayClosings.businessDate, date)),
      )
      .orderBy(desc(dayClosings.businessDate))
      .limit(1),
  );
  return {
    day: await cashDay(db, gymId, date, timezone),
    closing: row ? await liveClosing(row) : null,
    openingUsdCents: before?.countedUsdCents ?? 0,
    openingLbp: before?.countedLbp ?? 0,
  };
}

export async function listClosings(limit = 31) {
  const db = await getOperationalDb();
  const rows = await qAll(
    db
      .select()
      .from(dayClosings)
      .where(eq(dayClosings.gymId, currentGymId()))
      .orderBy(desc(dayClosings.businessDate))
      .limit(limit),
  );
  return Promise.all(rows.map(liveClosing));
}

export async function getReceipt(type: "sale" | "payment", id: number) {
  if (!Number.isSafeInteger(id)) return null;
  const db = await getOperationalDb();
  const gymId = currentGymId();
  if (type === "payment") {
    const row = await qGet(
      db
        .select({ p: payments, member: members.fullName })
        .from(payments)
        .innerJoin(members, eq(payments.memberId, members.id))
        .where(and(eq(payments.id, id), eq(payments.gymId, gymId))),
    );
    if (!row) return null;
    return {
      at: row.p.paidAt,
      memberId: row.p.memberId as number | null,
      member: row.member as string | null,
      lines: [
        {
          label: row.p.note ?? "Membership",
          quantity: 1,
          cents: row.p.amountCents,
        },
      ],
      totalCents: row.p.amountCents,
      method: row.p.method,
      currency: row.p.tenderedCurrency,
      rate: row.p.usdToLbpRate,
    };
  }
  const sale = await qGet(
    db
      .select()
      .from(sales)
      .where(and(eq(sales.id, id), eq(sales.gymId, gymId))),
  );
  if (!sale) return null;
  const items = await qAll(
    db
      .select({
        label: products.name,
        quantity: saleItems.quantity,
        unit: saleItems.unitPriceCents,
      })
      .from(saleItems)
      .innerJoin(products, eq(saleItems.productId, products.id))
      .where(eq(saleItems.saleId, id)),
  );
  return {
    at: sale.soldAt,
    memberId: null,
    member: null,
    lines: items.map((i) => ({
      label: i.label,
      quantity: i.quantity,
      cents: i.unit * i.quantity,
    })),
    totalCents: sale.totalCents,
    method: sale.method,
    currency: sale.tenderedCurrency,
    rate: sale.usdToLbpRate,
  };
}

export async function getCreditsLeft(
  subs: { id: number; creditsTotal: number | null }[],
) {
  const db = await getOperationalDb();
  const limited = subs.filter((s) => s.creditsTotal !== null);
  const used = await creditsUsed(
    db,
    limited.map((s) => s.id),
  );
  return new Map(
    limited.map((s) => [s.id, s.creditsTotal! - (used.get(s.id) ?? 0)]),
  );
}

// ---- classes

export async function listCoaches() {
  const db = await getOperationalDb();
  return qAll(
    db
      .select()
      .from(coaches)
      .where(eq(coaches.gymId, currentGymId()))
      .orderBy(asc(coaches.name)),
  );
}

export async function listClassTypes() {
  const db = await getOperationalDb();
  return qAll(
    db
      .select()
      .from(classTypes)
      .where(eq(classTypes.gymId, currentGymId()))
      .orderBy(asc(classTypes.name)),
  );
}

/** Classes starting from gym day `from` up to, not including, `to`. */
export async function listSessions(from: string, to: string, id?: number) {
  const db = await getOperationalDb();
  const { timezone } = await getSettings();
  return qAll(
    db
      .select({
        id: classSessions.id,
        startsAt: classSessions.startsAt,
        endsAt: classSessions.endsAt,
        capacity: classSessions.capacity,
        cancelledAt: classSessions.cancelledAt,
        name: classTypes.name,
        color: classTypes.color,
        coach: coaches.name,
        taken: sql<number>`(select count(*) from bookings where bookings.session_id = ${classSessions.id} and bookings.status in ('booked','attended','no_show'))`,
        waiting: sql<number>`(select count(*) from bookings where bookings.session_id = ${classSessions.id} and bookings.status = 'waitlist')`,
      })
      .from(classSessions)
      .innerJoin(classTypes, eq(classSessions.classTypeId, classTypes.id))
      .leftJoin(coaches, eq(classSessions.coachId, coaches.id))
      .where(
        and(
          eq(classSessions.gymId, currentGymId()),
          id
            ? eq(classSessions.id, id)
            : and(
                gte(classSessions.startsAt, gymDayRange(from, timezone).start),
                lt(classSessions.startsAt, gymDayRange(to, timezone).start),
              ),
        ),
      )
      .orderBy(asc(classSessions.startsAt)),
  );
}

export async function getSession(id: number) {
  const today = await getToday();
  const [session] = await listSessions(today, today, id || -1);
  if (!session) return null;
  const db = await getOperationalDb();
  const list = await qAll(
    db
      .select({
        id: bookings.id,
        status: bookings.status,
        creditUsed: bookings.creditUsed,
        memberId: members.id,
        name: members.fullName,
        phone: members.phone,
      })
      .from(bookings)
      .innerJoin(members, eq(bookings.memberId, members.id))
      .where(eq(bookings.sessionId, session.id))
      .orderBy(asc(bookings.bookedAt), asc(bookings.id)),
  );
  return { session, bookings: list };
}

export async function getUpcomingClasses(memberId: number) {
  const db = await getOperationalDb();
  return qAll(
    db
      .select({
        id: classSessions.id,
        startsAt: classSessions.startsAt,
        name: classTypes.name,
        status: bookings.status,
      })
      .from(bookings)
      .innerJoin(classSessions, eq(bookings.sessionId, classSessions.id))
      .innerJoin(classTypes, eq(classSessions.classTypeId, classTypes.id))
      .where(
        and(
          eq(bookings.memberId, memberId),
          inArray(bookings.status, ["booked", "waitlist"]),
          isNull(classSessions.cancelledAt),
          gte(classSessions.endsAt, new Date().toISOString()),
        ),
      )
      .orderBy(asc(classSessions.startsAt))
      .limit(10),
  );
}

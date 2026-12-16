import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { addDays, formatISO, startOfDay, subDays } from "date-fns";
import { db } from "@/db";
import { seedDatabase } from "@/db/seed";
import {
  members,
  payments,
  plans,
  products,
  saleItems,
  sales,
  settings,
  subscriptions,
} from "@/db/schema";

function day(d: Date) {
  return formatISO(d, { representation: "date" });
}

export function getSettings() {
  const row = db.select().from(settings).limit(1).get();
  return (
    row ?? {
      id: 0,
      gymName: "Spring Club",
      currency: "USD",
      usdToLbpRate: 89500,
      coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
      adminPasswordHash: null,
    }
  );
}

export function listMembers(search?: string) {
  const rows = db.select().from(members).orderBy(asc(members.fullName)).all();
  if (!search?.trim()) return rows;
  const q = search.trim().toLowerCase();
  return rows.filter(
    (m) =>
      m.fullName.toLowerCase().includes(q) ||
      m.email?.toLowerCase().includes(q) ||
      m.phone?.toLowerCase().includes(q),
  );
}

export function getMember(id: number) {
  return db.select().from(members).where(eq(members.id, id)).get();
}

export function getMemberDetail(id: number) {
  const member = getMember(id);
  if (!member) return null;

  const subs = db
    .select({
      id: subscriptions.id,
      status: subscriptions.status,
      startDate: subscriptions.startDate,
      endDate: subscriptions.endDate,
      frozenAt: subscriptions.frozenAt,
      planName: plans.name,
      planPriceCents: plans.priceCents,
      planId: plans.id,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(subscriptions.planId, plans.id))
    .where(eq(subscriptions.memberId, id))
    .orderBy(desc(subscriptions.createdAt))
    .all();

  const pays = db
    .select()
    .from(payments)
    .where(eq(payments.memberId, id))
    .orderBy(desc(payments.paidAt))
    .all();

  return { member, subscriptions: subs, payments: pays };
}

export function listPlans(activeOnly = false) {
  if (activeOnly) {
    return db
      .select()
      .from(plans)
      .where(eq(plans.active, true))
      .orderBy(asc(plans.priceCents))
      .all();
  }
  return db.select().from(plans).orderBy(asc(plans.priceCents)).all();
}

export function listSubscriptions() {
  return db
    .select({
      id: subscriptions.id,
      status: subscriptions.status,
      startDate: subscriptions.startDate,
      endDate: subscriptions.endDate,
      frozenAt: subscriptions.frozenAt,
      memberId: members.id,
      memberName: members.fullName,
      planId: plans.id,
      planName: plans.name,
      planPriceCents: plans.priceCents,
    })
    .from(subscriptions)
    .innerJoin(members, eq(subscriptions.memberId, members.id))
    .innerJoin(plans, eq(subscriptions.planId, plans.id))
    .orderBy(desc(subscriptions.createdAt))
    .all();
}

export function listProducts() {
  return db
    .select()
    .from(products)
    .where(eq(products.active, true))
    .orderBy(asc(products.name))
    .all();
}

export function listAllProducts() {
  return db.select().from(products).orderBy(asc(products.name)).all();
}

export function getDashboard() {
  const now = new Date();
  const todayStart = startOfDay(now).toISOString();
  const in7 = day(addDays(now, 7));
  const today = day(now);

  const allMembers = db.select().from(members).all();
  const activeMembers = allMembers.filter((m) => m.status === "active").length;

  const activeSubs = db
    .select({
      id: subscriptions.id,
      endDate: subscriptions.endDate,
      memberName: members.fullName,
      planName: plans.name,
      status: subscriptions.status,
    })
    .from(subscriptions)
    .innerJoin(members, eq(subscriptions.memberId, members.id))
    .innerJoin(plans, eq(subscriptions.planId, plans.id))
    .where(
      and(
        eq(subscriptions.status, "active"),
        lte(subscriptions.endDate, in7),
        gte(subscriptions.endDate, today),
      ),
    )
    .orderBy(asc(subscriptions.endDate))
    .all();

  const membershipIncomeToday =
    db
      .select({
        total: sql<number>`coalesce(sum(${payments.amountCents}), 0)`,
      })
      .from(payments)
      .where(gte(payments.paidAt, todayStart))
      .get()?.total ?? 0;

  const retailIncomeToday =
    db
      .select({
        total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
      })
      .from(sales)
      .where(gte(sales.soldAt, todayStart))
      .get()?.total ?? 0;

  const lowStock = db
    .select()
    .from(products)
    .where(
      and(
        eq(products.active, true),
        sql`${products.quantityOnHand} <= ${products.lowStockThreshold}`,
      ),
    )
    .all();

  // Last 7 days income mix
  const days: { date: string; membership: number; retail: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = subDays(now, i);
    const key = day(d);
    const next = day(addDays(d, 1));
    const membership =
      db
        .select({
          total: sql<number>`coalesce(sum(${payments.amountCents}), 0)`,
        })
        .from(payments)
        .where(
          and(gte(payments.paidAt, key), sql`${payments.paidAt} < ${next}`),
        )
        .get()?.total ?? 0;
    const retail =
      db
        .select({
          total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
        })
        .from(sales)
        .where(and(gte(sales.soldAt, key), sql`${sales.soldAt} < ${next}`))
        .get()?.total ?? 0;
    days.push({ date: key, membership, retail });
  }

  return {
    activeMembers,
    expiring: activeSubs,
    todayIncome: membershipIncomeToday + retailIncomeToday,
    membershipIncomeToday,
    retailIncomeToday,
    lowStock,
    days,
  };
}

export function getRevenue(from: string, to: string) {
  const toExclusive = day(addDays(new Date(to), 1));

  const membershipRows = db
    .select({
      id: payments.id,
      amountCents: payments.amountCents,
      paidAt: payments.paidAt,
      note: payments.note,
      memberName: members.fullName,
      method: payments.method,
    })
    .from(payments)
    .innerJoin(members, eq(payments.memberId, members.id))
    .where(
      and(gte(payments.paidAt, from), sql`${payments.paidAt} < ${toExclusive}`),
    )
    .orderBy(desc(payments.paidAt))
    .all()
    .map((r) => ({
      id: `p-${r.id}`,
      date: r.paidAt,
      source: "Membership" as const,
      description: `${r.memberName}${r.note ? ` · ${r.note}` : ""}`,
      amountCents: r.amountCents,
      method: r.method,
    }));

  const retailRows = db
    .select({
      id: sales.id,
      totalCents: sales.totalCents,
      soldAt: sales.soldAt,
      note: sales.note,
      method: sales.method,
    })
    .from(sales)
    .where(and(gte(sales.soldAt, from), sql`${sales.soldAt} < ${toExclusive}`))
    .orderBy(desc(sales.soldAt))
    .all()
    .map((r) => {
      const items = db
        .select({
          name: products.name,
          quantity: saleItems.quantity,
        })
        .from(saleItems)
        .innerJoin(products, eq(saleItems.productId, products.id))
        .where(eq(saleItems.saleId, r.id))
        .all();
      const desc =
        items.map((i) => `${i.name} ×${i.quantity}`).join(", ") ||
        r.note ||
        "Retail sale";
      return {
        id: `s-${r.id}`,
        date: r.soldAt,
        source: "Retail" as const,
        description: desc,
        amountCents: r.totalCents,
        method: r.method,
      };
    });

  const entries = [...membershipRows, ...retailRows].sort((a, b) =>
    a.date < b.date ? 1 : -1,
  );

  const membershipTotal = membershipRows.reduce(
    (s, r) => s + r.amountCents,
    0,
  );
  const retailTotal = retailRows.reduce((s, r) => s + r.amountCents, 0);

  return {
    entries,
    membershipTotal,
    retailTotal,
    total: membershipTotal + retailTotal,
  };
}

export function ensureSeeded() {
  const count = db.select({ c: sql<number>`count(*)` }).from(members).get()?.c;
  if (!count) {
    seedDatabase();
  }
}

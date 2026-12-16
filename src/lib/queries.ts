import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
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

type SqliteClient = {
  prepare: (sql: string) => {
    get: (...params: unknown[]) => { d: string } | undefined;
  };
};

function sqlite() {
  return (db as unknown as { $client: SqliteClient }).$client;
}

/** SQLite calendar date (UTC) — avoids JS `new Date()` during render. */
export function sqlToday() {
  return sqlite().prepare(`select date('now') as d`).get()?.d ?? "1970-01-01";
}

export function sqlDaysAgo(days: number) {
  return (
    sqlite()
      .prepare(`select date('now', ?) as d`)
      .get(`-${Math.abs(days)} days`)?.d ?? "1970-01-01"
  );
}

function sqlDateOffset(offset: string) {
  return (
    sqlite().prepare(`select date('now', ?) as d`).get(offset)?.d ??
    "1970-01-01"
  );
}

export const getSettings = cache(function getSettings() {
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
});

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
  const today = sqlToday();
  const in7 = sqlDateOffset("+7 days");
  const from7 = sqlDateOffset("-6 days");

  const activeMembers =
    db
      .select({ c: sql<number>`count(*)` })
      .from(members)
      .where(eq(members.status, "active"))
      .get()?.c ?? 0;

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
      .where(sql`date(${payments.paidAt}) = ${today}`)
      .get()?.total ?? 0;

  const retailIncomeToday =
    db
      .select({
        total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
      })
      .from(sales)
      .where(sql`date(${sales.soldAt}) = ${today}`)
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

  // Two grouped queries instead of 14 per-day round-trips
  const membershipByDay = new Map(
    db
      .select({
        day: sql<string>`date(${payments.paidAt})`,
        total: sql<number>`coalesce(sum(${payments.amountCents}), 0)`,
      })
      .from(payments)
      .where(sql`date(${payments.paidAt}) >= ${from7}`)
      .groupBy(sql`date(${payments.paidAt})`)
      .all()
      .map((r) => [r.day, r.total] as const),
  );

  const retailByDay = new Map(
    db
      .select({
        day: sql<string>`date(${sales.soldAt})`,
        total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
      })
      .from(sales)
      .where(sql`date(${sales.soldAt}) >= ${from7}`)
      .groupBy(sql`date(${sales.soldAt})`)
      .all()
      .map((r) => [r.day, r.total] as const),
  );

  const days: { date: string; membership: number; retail: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = sqlDateOffset(`-${i} days`);
    days.push({
      date: key,
      membership: membershipByDay.get(key) ?? 0,
      retail: retailByDay.get(key) ?? 0,
    });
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
  const toExclusive =
    sqlite().prepare(`select date(?, '+1 day') as d`).get(to)?.d ?? to;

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

  const saleRows = db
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
    .all();

  const saleIds = saleRows.map((r) => r.id);
  const itemsBySale = new Map<number, string>();
  if (saleIds.length) {
    const allItems = db
      .select({
        saleId: saleItems.saleId,
        name: products.name,
        quantity: saleItems.quantity,
      })
      .from(saleItems)
      .innerJoin(products, eq(saleItems.productId, products.id))
      .where(inArray(saleItems.saleId, saleIds))
      .all();
    for (const item of allItems) {
      const prev = itemsBySale.get(item.saleId);
      const bit = `${item.name} ×${item.quantity}`;
      itemsBySale.set(item.saleId, prev ? `${prev}, ${bit}` : bit);
    }
  }

  const retailRows = saleRows.map((r) => ({
    id: `s-${r.id}`,
    date: r.soldAt,
    source: "Retail" as const,
    description: itemsBySale.get(r.id) || r.note || "Retail sale",
    amountCents: r.totalCents,
    method: r.method,
  }));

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

let seedChecked = false;

export function ensureSeeded() {
  if (seedChecked) return;
  const count = db.select({ c: sql<number>`count(*)` }).from(members).get()?.c;
  if (!count) {
    seedDatabase();
  }
  seedChecked = true;
}

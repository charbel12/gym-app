import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getOperationalDb } from "@/db";
import { seedDatabase } from "@/db/seed";
import {
  members,
  payments,
  plans,
  products,
  saleItems,
  sales,
  subscriptions,
  syncState,
  users,
} from "@/db/schema";
import { currentGymId, readSettingsRow } from "./context";
import { qAll, qGet, qRun } from "./exec";
import { hashUserPassword } from "@/lib/auth";
import { newRowId } from "./ids";

function addDaysIso(base: string, days: number) {
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Calendar date (UTC). Avoids depending on a specific SQLite driver. */
export function sqlToday() {
  return new Date().toISOString().slice(0, 10);
}

export function sqlDaysAgo(days: number) {
  return addDaysIso(sqlToday(), -Math.abs(days));
}

function sqlDateOffset(days: number) {
  return addDaysIso(sqlToday(), days);
}

const DEFAULT_SETTINGS = {
  id: 0,
  gymId: 1,
  gymName: "Spring Club",
  currency: "USD",
  usdToLbpRate: 89500,
  coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
  adminPasswordHash: null as string | null,
  mode: "local" as const,
  updatedAt: "",
};

export const getSettings = cache(async function getSettings() {
  const row = await readSettingsRow();
  return row ?? DEFAULT_SETTINGS;
});

export async function listMembers(search?: string) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const rows = await qAll(
    db
      .select()
      .from(members)
      .where(eq(members.gymId, gymId))
      .orderBy(asc(members.fullName)),
  );
  if (!search?.trim()) return rows;
  const q = search.trim().toLowerCase();
  return rows.filter(
    (m) =>
      m.fullName.toLowerCase().includes(q) ||
      m.email?.toLowerCase().includes(q) ||
      m.phone?.toLowerCase().includes(q),
  );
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

export async function getMemberDetail(id: number) {
  const member = await getMember(id);
  if (!member) return null;
  const db = await getOperationalDb();
  const gymId = currentGymId();

  const subs = await qAll(
    db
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
      .where(
        and(eq(subscriptions.memberId, id), eq(subscriptions.gymId, gymId)),
      )
      .orderBy(desc(subscriptions.createdAt)),
  );

  const pays = await qAll(
    db
      .select()
      .from(payments)
      .where(and(eq(payments.memberId, id), eq(payments.gymId, gymId)))
      .orderBy(desc(payments.paidAt)),
  );

  return { member, subscriptions: subs, payments: pays };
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

export async function listSubscriptions() {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  return qAll(
    db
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
      .where(eq(subscriptions.gymId, gymId))
      .orderBy(desc(subscriptions.createdAt)),
  );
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
  const today = sqlToday();
  const in7 = sqlDateOffset(7);
  const from7 = sqlDateOffset(-6);

  const activeMembers =
    (
      await qGet(
        db
          .select({ c: sql<number>`count(*)` })
          .from(members)
          .where(and(eq(members.status, "active"), eq(members.gymId, gymId))),
      )
    )?.c ?? 0;

  const activeSubs = await qAll(
    db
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
          eq(subscriptions.gymId, gymId),
          eq(subscriptions.status, "active"),
          lte(subscriptions.endDate, in7),
          gte(subscriptions.endDate, today),
        ),
      )
      .orderBy(asc(subscriptions.endDate)),
  );

  const membershipIncomeToday =
    (
      await qGet(
        db
          .select({
            total: sql<number>`coalesce(sum(${payments.amountCents}), 0)`,
          })
          .from(payments)
          .where(
            and(
              eq(payments.gymId, gymId),
              sql`date(${payments.paidAt}) = ${today}`,
            ),
          ),
      )
    )?.total ?? 0;

  const retailIncomeToday =
    (
      await qGet(
        db
          .select({
            total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
          })
          .from(sales)
          .where(
            and(eq(sales.gymId, gymId), sql`date(${sales.soldAt}) = ${today}`),
          ),
      )
    )?.total ?? 0;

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

  const membershipByDay = new Map(
    (
      await qAll(
        db
          .select({
            day: sql<string>`date(${payments.paidAt})`,
            total: sql<number>`coalesce(sum(${payments.amountCents}), 0)`,
          })
          .from(payments)
          .where(
            and(
              eq(payments.gymId, gymId),
              sql`date(${payments.paidAt}) >= ${from7}`,
            ),
          )
          .groupBy(sql`date(${payments.paidAt})`),
      )
    ).map((r) => [r.day, r.total] as const),
  );

  const retailByDay = new Map(
    (
      await qAll(
        db
          .select({
            day: sql<string>`date(${sales.soldAt})`,
            total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
          })
          .from(sales)
          .where(
            and(eq(sales.gymId, gymId), sql`date(${sales.soldAt}) >= ${from7}`),
          )
          .groupBy(sql`date(${sales.soldAt})`),
      )
    ).map((r) => [r.day, r.total] as const),
  );

  const days: { date: string; membership: number; retail: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = sqlDateOffset(-i);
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

export async function getRevenue(from: string, to: string) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const toExclusive = addDaysIso(to, 1);

  const membershipRows = (
    await qAll(
      db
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
          and(
            eq(payments.gymId, gymId),
            gte(payments.paidAt, from),
            sql`${payments.paidAt} < ${toExclusive}`,
          ),
        )
        .orderBy(desc(payments.paidAt)),
    )
  ).map((r) => ({
    id: `p-${r.id}`,
    date: r.paidAt,
    source: "Membership" as const,
    description: `${r.memberName}${r.note ? ` · ${r.note}` : ""}`,
    amountCents: r.amountCents,
    method: r.method,
  }));

  const saleRows = await qAll(
    db
      .select({
        id: sales.id,
        totalCents: sales.totalCents,
        soldAt: sales.soldAt,
        note: sales.note,
        method: sales.method,
      })
      .from(sales)
      .where(
        and(
          eq(sales.gymId, gymId),
          gte(sales.soldAt, from),
          sql`${sales.soldAt} < ${toExclusive}`,
        ),
      )
      .orderBy(desc(sales.soldAt)),
  );

  const saleIds = saleRows.map((r) => r.id);
  const itemsBySale = new Map<number, string>();
  if (saleIds.length) {
    const allItems = await qAll(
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

  const membershipTotal = membershipRows.reduce((s, r) => s + r.amountCents, 0);
  const retailTotal = retailRows.reduce((s, r) => s + r.amountCents, 0);

  return {
    entries,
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

async function ensureDefaultOwner() {
  const db = await getOperationalDb();
  const existing = await qGet(db.select().from(users).limit(1));
  if (existing) return;
  const ts = new Date().toISOString();
  await qRun(
    db.insert(users).values({
      id: newRowId(),
      gymId: currentGymId(),
      email: "owner@springclub.local",
      passwordHash: hashUserPassword("owner@springclub.local", "forge-admin"),
      role: "owner",
      createdAt: ts,
      updatedAt: ts,
    }),
  );
}

let seedChecked = false;

export async function ensureSeeded() {
  if (seedChecked) return;
  const db = await getOperationalDb();
  const count = (
    await qGet(db.select({ c: sql<number>`count(*)` }).from(members))
  )?.c;
  if (!count) {
    await seedDatabase();
  }
  await ensureDefaultOwner();
  seedChecked = true;
}

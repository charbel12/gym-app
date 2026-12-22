import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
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

export const PAGE_SIZE = 50;

/** A 1-based page number within range, from an untrusted URL value. */
export function clampPage(page: number | string | undefined, total: number) {
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const n = Math.floor(Number(page));
  return Number.isFinite(n) && n > 1 ? Math.min(n, last) : 1;
}

function likePattern(search: string) {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

export async function listMembers(search?: string, page?: number | string) {
  const db = await getOperationalDb();
  const term = search?.trim();
  const pattern = term ? likePattern(term) : "";
  const where = and(
    eq(members.gymId, currentGymId()),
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

  return { member, subscriptions: subs, payments: pays, paymentCount };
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
  const where = and(
    eq(subscriptions.gymId, currentGymId()),
    options.expiringOnly
      ? and(
          eq(subscriptions.status, "active"),
          gte(subscriptions.endDate, sqlToday()),
          lte(subscriptions.endDate, sqlDateOffset(7)),
        )
      : inArray(subscriptions.status, ["active", "frozen"]),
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

  const expiringWhere = and(
    eq(subscriptions.gymId, gymId),
    eq(subscriptions.status, "active"),
    lte(subscriptions.endDate, in7),
    gte(subscriptions.endDate, today),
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
      })
      .from(subscriptions)
      .innerJoin(members, eq(subscriptions.memberId, members.id))
      .innerJoin(plans, eq(subscriptions.planId, plans.id))
      .where(expiringWhere)
      .orderBy(asc(subscriptions.endDate), asc(subscriptions.id))
      .limit(10),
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
    expiring,
    expiringCount,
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
  const toExclusive = addDaysIso(to, 1);

  const paymentWhere = and(
    eq(payments.gymId, gymId),
    gte(payments.paidAt, from),
    lt(payments.paidAt, toExclusive),
  );
  const saleWhere = and(
    eq(sales.gymId, gymId),
    gte(sales.soldAt, from),
    lt(sales.soldAt, toExclusive),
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
    date: r.date,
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

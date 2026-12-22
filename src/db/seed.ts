import { eq, sql } from "drizzle-orm";
import { MIGRATE_CHARGES } from "./migrate";
import { addDays, subDays } from "date-fns";
import { gymDate } from "../lib/dates";
import { hashPassword } from "../lib/password";
import { getOperationalDb } from "./index";
import {
  gyms,
  members,
  payments,
  plans,
  products,
  sales,
  saleItems,
  settings,
  stockMoves,
  subscriptions,
  syncLog,
  syncRejections,
  bookings,
  classSessions,
  classTypes,
  coaches,
  checkIns,
  dayClosings,
  cashExchanges,
  auditLog,
  expenses,
  refundItems,
  refunds,
  charges,
  reminders,
  users,
} from "./schema";

function iso(d: Date) {
  return d.toISOString();
}

function day(d: Date) {
  return gymDate(d);
}

export async function seedDatabase() {
  const db = await getOperationalDb();
  const gymId = 1;
  const now = new Date();
  const today = day(now);
  const ts = iso(now);

  await db.delete(syncRejections).run();
  // An empty log is rebuilt from the new rows when the server next starts.
  await db.delete(syncLog).run();
  await db.delete(bookings).run();
  await db.delete(classSessions).run();
  await db.delete(classTypes).run();
  await db.delete(coaches).run();
  await db.delete(checkIns).run();
  await db.delete(dayClosings).run();
  await db.delete(cashExchanges).run();
  await db.delete(auditLog).run();
  await db.delete(expenses).run();
  await db.delete(refundItems).run();
  await db.delete(refunds).run();
  await db.delete(reminders).run();
  await db.delete(saleItems).run();
  await db.delete(sales).run();
  await db.delete(stockMoves).run();
  await db.delete(payments).run();
  await db.delete(charges).run();
  await db.delete(subscriptions).run();
  await db.delete(products).run();
  await db.delete(plans).run();
  await db.delete(members).run();
  await db.delete(users).run();
  await db.delete(settings).run();

  const existingGym = await db.select().from(gyms).where(eq(gyms.id, gymId)).get();
  if (!existingGym) {
    await db
      .insert(gyms)
      .values({
        id: gymId,
        name: "Spring Club",
        mode: "local",
        createdAt: ts,
      })
      .run();
  }

  await db
    .insert(settings)
    .values({
      gymId,
      gymName: "Spring Club",
      currency: "USD",
      usdToLbpRate: 89500,
      coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
      mode: "local",
      updatedAt: ts,
    })
    .run();

  await db
    .insert(users)
    .values({
      gymId,
      email: "owner@springclub.local",
      passwordHash: await hashPassword("forge-admin"),
      role: "owner",
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  const planRows = await db
    .insert(plans)
    .values([
      {
        gymId,
        name: "Monthly Unlimited",
        description: "Full gym access for 30 days",
        durationDays: 30,
        priceCents: 7900,
        classCredits: null,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Quarterly",
        description: "90 days of unlimited access",
        durationDays: 90,
        priceCents: 19900,
        classCredits: null,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Annual",
        description: "Best value — full year",
        durationDays: 365,
        priceCents: 69900,
        classCredits: null,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Class Pack 10",
        description: "10 drop-in class credits",
        durationDays: 60,
        priceCents: 12000,
        classCredits: 10,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
    ])
    .returning()
    .all();

  const memberRows = await db
    .insert(members)
    .values([
      {
        gymId,
        fullName: "Maya Chen",
        email: "maya.chen@email.com",
        phone: "+1 555 0142",
        notes: "Prefers morning classes. Interested in PT intro.",
        status: "active",
        createdAt: iso(subDays(now, 120)),
        updatedAt: ts,
      },
      {
        gymId,
        fullName: "Omar Haddad",
        email: "omar.h@email.com",
        phone: "+1 555 0198",
        notes: null,
        status: "active",
        createdAt: iso(subDays(now, 200)),
        updatedAt: ts,
      },
      {
        gymId,
        fullName: "Leila Nassif",
        email: "leila.n@email.com",
        phone: "+1 555 0111",
        notes: "Class pack member",
        status: "active",
        createdAt: iso(subDays(now, 40)),
        updatedAt: ts,
      },
      {
        gymId,
        fullName: "Chris Park",
        email: "chris.park@email.com",
        phone: "+1 555 0166",
        notes: null,
        status: "active",
        createdAt: iso(subDays(now, 80)),
        updatedAt: ts,
      },
      {
        gymId,
        fullName: "Sofia Reyes",
        email: "sofia.r@email.com",
        phone: "+1 555 0177",
        notes: "Travel freeze last month",
        status: "paused",
        createdAt: iso(subDays(now, 150)),
        updatedAt: ts,
      },
      {
        gymId,
        fullName: "Jordan Blake",
        email: "j.blake@email.com",
        phone: "+1 555 0188",
        notes: "Did not renew",
        status: "expired",
        createdAt: iso(subDays(now, 400)),
        updatedAt: iso(subDays(now, 10)),
      },
    ])
    .returning()
    .all();

  const [monthly, quarterly, , classPack] = planRows;
  const [maya, omar, leila, chris, sofia, jordan] = memberRows;

  const subRows = await db
    .insert(subscriptions)
    .values([
      {
        gymId,
        memberId: maya.id,
        planId: monthly.id,
        status: "active",
        startDate: day(subDays(now, 27)),
        endDate: day(addDays(now, 3)),
        createdAt: iso(subDays(now, 27)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: omar.id,
        planId: quarterly.id,
        status: "active",
        startDate: day(subDays(now, 5)),
        endDate: day(addDays(now, 85)),
        createdAt: iso(subDays(now, 5)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: leila.id,
        planId: classPack.id,
        creditsTotal: 10,
        status: "active",
        startDate: day(subDays(now, 20)),
        endDate: day(addDays(now, 40)),
        createdAt: iso(subDays(now, 20)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: chris.id,
        planId: monthly.id,
        status: "active",
        startDate: day(subDays(now, 6)),
        endDate: day(addDays(now, 24)),
        createdAt: iso(subDays(now, 6)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: sofia.id,
        planId: monthly.id,
        status: "frozen",
        startDate: day(subDays(now, 15)),
        endDate: day(addDays(now, 15)),
        frozenAt: day(subDays(now, 3)),
        createdAt: iso(subDays(now, 15)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: jordan.id,
        planId: monthly.id,
        status: "expired",
        startDate: day(subDays(now, 60)),
        endDate: day(subDays(now, 30)),
        createdAt: iso(subDays(now, 60)),
        updatedAt: ts,
      },
    ])
    .returning()
    .all();

  await db
    .insert(payments)
    .values([
      {
        gymId,
        memberId: maya.id,
        subscriptionId: subRows[0].id,
        amountCents: 7900,
        method: "card",
        note: "Membership renew",
        paidAt: iso(subDays(now, 27)),
        createdAt: iso(subDays(now, 27)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: maya.id,
        subscriptionId: null,
        amountCents: 7900,
        method: "card",
        note: "Membership",
        paidAt: iso(subDays(now, 57)),
        createdAt: iso(subDays(now, 57)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: omar.id,
        subscriptionId: subRows[1].id,
        amountCents: 19900,
        method: "cash",
        note: "Quarterly start",
        paidAt: iso(subDays(now, 5)),
        createdAt: iso(subDays(now, 5)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: leila.id,
        subscriptionId: subRows[2].id,
        amountCents: 12000,
        method: "card",
        note: "Class pack",
        paidAt: iso(subDays(now, 20)),
        createdAt: iso(subDays(now, 20)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: chris.id,
        subscriptionId: subRows[3].id,
        amountCents: 7900,
        method: "card",
        note: "Membership",
        paidAt: iso(subDays(now, 6)),
        createdAt: iso(subDays(now, 6)),
        updatedAt: ts,
      },
      {
        gymId,
        memberId: maya.id,
        subscriptionId: subRows[0].id,
        amountCents: 7900,
        method: "card",
        note: "Early renew",
        paidAt: ts,
        createdAt: ts,
        updatedAt: ts,
      },
    ])
    .run();

  const productRows = await db
    .insert(products)
    .values([
      {
        gymId,
        name: "Whey Protein 2lb",
        sku: "SUP-01",
        priceCents: 4200,
        quantityOnHand: 4,
        lowStockThreshold: 5,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Lifting Belt M",
        sku: "ACC-12",
        priceCents: 5800,
        quantityOnHand: 2,
        lowStockThreshold: 3,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Gym Towel",
        sku: "MER-03",
        priceCents: 1200,
        quantityOnHand: 6,
        lowStockThreshold: 8,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Electrolyte Drink",
        sku: "DRK-02",
        priceCents: 350,
        quantityOnHand: 48,
        lowStockThreshold: 12,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        name: "Resistance Bands Set",
        sku: "ACC-07",
        priceCents: 2400,
        quantityOnHand: 15,
        lowStockThreshold: 5,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      },
    ])
    .returning()
    .all();

  for (const p of productRows) {
    await db
      .insert(stockMoves)
      .values({
        gymId,
        productId: p.id,
        delta: p.quantityOnHand,
        reason: "Initial stock",
        createdAt: iso(subDays(now, 30)),
        updatedAt: ts,
      })
      .run();
  }

  const sale = await db
    .insert(sales)
    .values({
      gymId,
      totalCents: 1900,
      method: "cash",
      note: "Front desk",
      soldAt: ts,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();

  const drink = productRows.find((p) => p.sku === "DRK-02")!;
  const towel = productRows.find((p) => p.sku === "MER-03")!;

  await db
    .insert(saleItems)
    .values([
      {
        gymId,
        saleId: sale.id,
        productId: drink.id,
        quantity: 2,
        unitPriceCents: drink.priceCents,
        lineTotalCents: drink.priceCents * 2,
        updatedAt: ts,
      },
      {
        gymId,
        saleId: sale.id,
        productId: towel.id,
        quantity: 1,
        unitPriceCents: towel.priceCents,
        lineTotalCents: towel.priceCents,
        updatedAt: ts,
      },
    ])
    .run();

  await db
    .insert(stockMoves)
    .values([
      {
        gymId,
        productId: drink.id,
        delta: -2,
        reason: `Sale #${sale.id}`,
        createdAt: ts,
        updatedAt: ts,
      },
      {
        gymId,
        productId: towel.id,
        delta: -1,
        reason: `Sale #${sale.id}`,
        createdAt: ts,
        updatedAt: ts,
      },
    ])
    .run();

  await db
    .update(products)
    .set({ quantityOnHand: drink.quantityOnHand - 2, updatedAt: ts })
    .where(eq(products.id, drink.id))
    .run();
  await db
    .update(products)
    .set({ quantityOnHand: towel.quantityOnHand - 1, updatedAt: ts })
    .where(eq(products.id, towel.id))
    .run();

  const sale2 = await db
    .insert(sales)
    .values({
      gymId,
      totalCents: 4200,
      method: "card",
      note: null,
      soldAt: iso(subDays(now, 1)),
      createdAt: iso(subDays(now, 1)),
      updatedAt: ts,
    })
    .returning()
    .get();

  const whey = productRows.find((p) => p.sku === "SUP-01")!;
  await db
    .insert(saleItems)
    .values({
      gymId,
      saleId: sale2.id,
      productId: whey.id,
      quantity: 1,
      unitPriceCents: whey.priceCents,
      lineTotalCents: whey.priceCents,
      updatedAt: ts,
    })
    .run();

  // The demo payments were all in full; give each its charge.
  db.run(sql.raw(MIGRATE_CHARGES));

  console.log(`Seeded SQLite (${today})`);
}

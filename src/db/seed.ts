import { eq } from "drizzle-orm";
import { addDays, formatISO, subDays } from "date-fns";
import { db } from "./index";
import {
  members,
  payments,
  plans,
  products,
  sales,
  saleItems,
  settings,
  stockMoves,
  subscriptions,
} from "./schema";

function iso(d: Date) {
  return formatISO(d, { representation: "complete" });
}

function day(d: Date) {
  return formatISO(d, { representation: "date" });
}

export function seedDatabase() {
  // Reset tables (order matters for FKs)
  db.delete(saleItems).run();
  db.delete(sales).run();
  db.delete(stockMoves).run();
  db.delete(payments).run();
  db.delete(subscriptions).run();
  db.delete(products).run();
  db.delete(plans).run();
  db.delete(members).run();
  db.delete(settings).run();

  const now = new Date();
  const today = day(now);

  db.insert(settings)
    .values({
      gymName: "Spring Club",
      currency: "USD",
      usdToLbpRate: 89500,
      coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
    })
    .run();

  const planRows = db
    .insert(plans)
    .values([
      {
        name: "Monthly Unlimited",
        description: "Full gym access for 30 days",
        durationDays: 30,
        priceCents: 7900,
        classCredits: null,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Quarterly",
        description: "90 days of unlimited access",
        durationDays: 90,
        priceCents: 19900,
        classCredits: null,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Annual",
        description: "Best value — full year",
        durationDays: 365,
        priceCents: 69900,
        classCredits: null,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Class Pack 10",
        description: "10 drop-in class credits",
        durationDays: 60,
        priceCents: 12000,
        classCredits: 10,
        active: true,
        createdAt: iso(now),
      },
    ])
    .returning()
    .all();

  const memberRows = db
    .insert(members)
    .values([
      {
        fullName: "Maya Chen",
        email: "maya.chen@email.com",
        phone: "+1 555 0142",
        notes: "Prefers morning classes. Interested in PT intro.",
        status: "active",
        createdAt: iso(subDays(now, 120)),
        updatedAt: iso(now),
      },
      {
        fullName: "Omar Haddad",
        email: "omar.h@email.com",
        phone: "+1 555 0198",
        notes: null,
        status: "active",
        createdAt: iso(subDays(now, 200)),
        updatedAt: iso(now),
      },
      {
        fullName: "Leila Nassif",
        email: "leila.n@email.com",
        phone: "+1 555 0111",
        notes: "Class pack member",
        status: "active",
        createdAt: iso(subDays(now, 40)),
        updatedAt: iso(now),
      },
      {
        fullName: "Chris Park",
        email: "chris.park@email.com",
        phone: "+1 555 0166",
        notes: null,
        status: "active",
        createdAt: iso(subDays(now, 80)),
        updatedAt: iso(now),
      },
      {
        fullName: "Sofia Reyes",
        email: "sofia.r@email.com",
        phone: "+1 555 0177",
        notes: "Travel freeze last month",
        status: "paused",
        createdAt: iso(subDays(now, 150)),
        updatedAt: iso(now),
      },
      {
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

  const subRows = db
    .insert(subscriptions)
    .values([
      {
        memberId: maya.id,
        planId: monthly.id,
        status: "active",
        startDate: day(subDays(now, 27)),
        endDate: day(addDays(now, 3)),
        createdAt: iso(subDays(now, 27)),
      },
      {
        memberId: omar.id,
        planId: quarterly.id,
        status: "active",
        startDate: day(subDays(now, 5)),
        endDate: day(addDays(now, 85)),
        createdAt: iso(subDays(now, 5)),
      },
      {
        memberId: leila.id,
        planId: classPack.id,
        status: "active",
        startDate: day(subDays(now, 20)),
        endDate: day(addDays(now, 40)),
        createdAt: iso(subDays(now, 20)),
      },
      {
        memberId: chris.id,
        planId: monthly.id,
        status: "active",
        startDate: day(subDays(now, 6)),
        endDate: day(addDays(now, 24)),
        createdAt: iso(subDays(now, 6)),
      },
      {
        memberId: sofia.id,
        planId: monthly.id,
        status: "frozen",
        startDate: day(subDays(now, 15)),
        endDate: day(addDays(now, 15)),
        frozenAt: day(subDays(now, 3)),
        createdAt: iso(subDays(now, 15)),
      },
      {
        memberId: jordan.id,
        planId: monthly.id,
        status: "expired",
        startDate: day(subDays(now, 60)),
        endDate: day(subDays(now, 30)),
        createdAt: iso(subDays(now, 60)),
      },
    ])
    .returning()
    .all();

  db.insert(payments)
    .values([
      {
        memberId: maya.id,
        subscriptionId: subRows[0].id,
        amountCents: 7900,
        method: "card",
        note: "Membership renew",
        paidAt: iso(subDays(now, 27)),
        createdAt: iso(subDays(now, 27)),
      },
      {
        memberId: maya.id,
        subscriptionId: null,
        amountCents: 7900,
        method: "card",
        note: "Membership",
        paidAt: iso(subDays(now, 57)),
        createdAt: iso(subDays(now, 57)),
      },
      {
        memberId: omar.id,
        subscriptionId: subRows[1].id,
        amountCents: 19900,
        method: "cash",
        note: "Quarterly start",
        paidAt: iso(subDays(now, 5)),
        createdAt: iso(subDays(now, 5)),
      },
      {
        memberId: leila.id,
        subscriptionId: subRows[2].id,
        amountCents: 12000,
        method: "card",
        note: "Class pack",
        paidAt: iso(subDays(now, 20)),
        createdAt: iso(subDays(now, 20)),
      },
      {
        memberId: chris.id,
        subscriptionId: subRows[3].id,
        amountCents: 7900,
        method: "card",
        note: "Membership",
        paidAt: iso(subDays(now, 6)),
        createdAt: iso(subDays(now, 6)),
      },
      {
        memberId: maya.id,
        subscriptionId: subRows[0].id,
        amountCents: 7900,
        method: "card",
        note: "Early renew",
        paidAt: iso(now),
        createdAt: iso(now),
      },
    ])
    .run();

  const productRows = db
    .insert(products)
    .values([
      {
        name: "Whey Protein 2lb",
        sku: "SUP-01",
        priceCents: 4200,
        quantityOnHand: 4,
        lowStockThreshold: 5,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Lifting Belt M",
        sku: "ACC-12",
        priceCents: 5800,
        quantityOnHand: 2,
        lowStockThreshold: 3,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Gym Towel",
        sku: "MER-03",
        priceCents: 1200,
        quantityOnHand: 6,
        lowStockThreshold: 8,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Electrolyte Drink",
        sku: "DRK-02",
        priceCents: 350,
        quantityOnHand: 48,
        lowStockThreshold: 12,
        active: true,
        createdAt: iso(now),
      },
      {
        name: "Resistance Bands Set",
        sku: "ACC-07",
        priceCents: 2400,
        quantityOnHand: 15,
        lowStockThreshold: 5,
        active: true,
        createdAt: iso(now),
      },
    ])
    .returning()
    .all();

  for (const p of productRows) {
    db.insert(stockMoves)
      .values({
        productId: p.id,
        delta: p.quantityOnHand,
        reason: "Initial stock",
        createdAt: iso(subDays(now, 30)),
      })
      .run();
  }

  const sale = db
    .insert(sales)
    .values({
      totalCents: 1900,
      method: "cash",
      note: "Front desk",
      soldAt: iso(now),
      createdAt: iso(now),
    })
    .returning()
    .get();

  const drink = productRows.find((p) => p.sku === "DRK-02")!;
  const towel = productRows.find((p) => p.sku === "MER-03")!;

  db.insert(saleItems)
    .values([
      {
        saleId: sale.id,
        productId: drink.id,
        quantity: 2,
        unitPriceCents: drink.priceCents,
        lineTotalCents: drink.priceCents * 2,
      },
      {
        saleId: sale.id,
        productId: towel.id,
        quantity: 1,
        unitPriceCents: towel.priceCents,
        lineTotalCents: towel.priceCents,
      },
    ])
    .run();

  db.insert(stockMoves)
    .values([
      {
        productId: drink.id,
        delta: -2,
        reason: `Sale #${sale.id}`,
        createdAt: iso(now),
      },
      {
        productId: towel.id,
        delta: -1,
        reason: `Sale #${sale.id}`,
        createdAt: iso(now),
      },
    ])
    .run();

  db.update(products)
    .set({ quantityOnHand: drink.quantityOnHand - 2 })
    .where(eq(products.id, drink.id))
    .run();
  db.update(products)
    .set({ quantityOnHand: towel.quantityOnHand - 1 })
    .where(eq(products.id, towel.id))
    .run();

  // Extra historical retail sale
  const sale2 = db
    .insert(sales)
    .values({
      totalCents: 4200,
      method: "card",
      note: null,
      soldAt: iso(subDays(now, 1)),
      createdAt: iso(subDays(now, 1)),
    })
    .returning()
    .get();

  const whey = productRows.find((p) => p.sku === "SUP-01")!;
  db.insert(saleItems)
    .values({
      saleId: sale2.id,
      productId: whey.id,
      quantity: 1,
      unitPriceCents: whey.priceCents,
      lineTotalCents: whey.priceCents,
    })
    .run();

  console.log(`Seeded SQLite at data/gym.sqlite (${today})`);
}

import { and, eq, sql } from "drizzle-orm";
import { addDays, formatISO } from "date-fns";
import { getOperationalDb } from "@/db";
import {
  members,
  payments,
  plans,
  products,
  saleItems,
  sales,
  settings,
  stockMoves,
  subscriptions,
  users,
} from "@/db/schema";
import { currentGymId, readSettingsRow } from "./context";
import { qGet, qOne, qRun } from "./exec";
import { enqueueOutbox } from "./outbox";
import { newRowId } from "./ids";
import { getSettings } from "./queries";
import { displayToUsdCents, normalizeCurrency } from "@/lib/money";
import { setLocalPasswordHash, verifyPassword } from "@/lib/auth";
import {
  MIN_PASSWORD_LENGTH,
  checkPassword,
  hashPassword,
  legacyUserInput,
} from "@/lib/password";

function nowIso() {
  return formatISO(new Date());
}

function day(d: Date) {
  return formatISO(d, { representation: "date" });
}

async function afterWrite(entity: string, row: { id: number } | undefined) {
  if (!row) return;
  await enqueueOutbox(entity, row.id, row);
}

export async function setDisplayCurrency(currencyRaw: string) {
  const currency = normalizeCurrency(currencyRaw);
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const ts = nowIso();
  const row = await getSettings();
  if (row.id) {
    await qRun(
      db
        .update(settings)
        .set({ currency, updatedAt: ts })
        .where(eq(settings.id, row.id)),
    );
    const updated = await qGet(db.select().from(settings).where(eq(settings.id, row.id)),
    );
    await afterWrite("settings", updated);
  } else {
    const inserted = await qOne(
      db
        .insert(settings)
        .values({
          gymId,
          gymName: "Spring Club",
          currency,
          usdToLbpRate: 89500,
          coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
          mode: "local",
          updatedAt: ts,
        })
        .returning()
        .get());
    await afterWrite("settings", inserted);
  }
}

export async function setUsdToLbpRate(rateRaw: number) {
  const rate = Math.max(1, Math.round(rateRaw));
  if (!rate) return { error: "Enter a valid LBP per USD rate" };
  const db = await getOperationalDb();
  const row = await getSettings();
  if (row.id) {
    const ts = nowIso();
    await qRun(
      db
        .update(settings)
        .set({ usdToLbpRate: rate, updatedAt: ts })
        .where(eq(settings.id, row.id)),
    );
    const updated = await qGet(db.select().from(settings).where(eq(settings.id, row.id)),
    );
    await afterWrite("settings", updated);
  }
  return { ok: true as const };
}

export async function setAppMode(mode: "local" | "cloud") {
  const db = await getOperationalDb();
  const row = await getSettings();
  const ts = nowIso();
  if (row.id) {
    await qRun(
      db
        .update(settings)
        .set({ mode, updatedAt: ts })
        .where(eq(settings.id, row.id)),
    );
  } else {
    await qRun(
      db.insert(settings).values({
        gymId: currentGymId(),
        gymName: "Spring Club",
        currency: "USD",
        usdToLbpRate: 89500,
        coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
        mode,
        updatedAt: ts,
      }),
    );
  }
  return { ok: true as const };
}

async function priceFromDisplay(value: string) {
  const s = await getSettings();
  return displayToUsdCents(value, s.currency, s.usdToLbpRate);
}

export async function createMember(input: {
  fullName: string;
  email?: string;
  phone?: string;
  notes?: string;
  planId?: number;
  method?: string;
}) {
  const fullName = input.fullName.trim();
  if (!fullName) return { error: "Name is required" };
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const ts = nowIso();

  const member = await qOne(
    db
      .insert(members)
      .values({
        id: newRowId(),
        gymId,
        fullName,
        email: input.email || null,
        phone: input.phone || null,
        notes: input.notes || null,
        status: "active",
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  if (!member) return { error: "Could not create member" };
  await afterWrite("members", member);

  const planId = input.planId || 0;
  if (planId) {
    const plan = await qGet(db
        .select()
        .from(plans)
        .where(and(eq(plans.id, planId), eq(plans.gymId, gymId))),
    );
    if (!plan || !plan.active) {
      return { error: "Selected plan is not available" };
    }
    const start = new Date();
    const end = addDays(start, plan.durationDays);
    const sub = await qOne(
      db
        .insert(subscriptions)
        .values({
          id: newRowId(),
          gymId,
          memberId: member.id,
          planId: plan.id,
          status: "active",
          startDate: day(start),
          endDate: day(end),
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get());
    await afterWrite("subscriptions", sub);
    const payment = await qOne(db
        .insert(payments)
        .values({
          id: newRowId(),
          gymId,
          memberId: member.id,
          subscriptionId: sub!.id,
          amountCents: plan.priceCents,
          method: input.method || "cash",
          note: `${plan.name} · new`,
          paidAt: ts,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get());
    await afterWrite("payments", payment);
  }

  return { ok: true as const, memberId: member.id };
}

export async function updateMember(input: {
  id: number;
  fullName: string;
  email?: string;
  phone?: string;
  notes?: string;
  status?: string;
}) {
  const id = input.id;
  const fullName = input.fullName.trim();
  if (!id || !fullName) return { error: "Invalid member" };
  const db = await getOperationalDb();
  const gymId = currentGymId();
  await qRun(
    db
      .update(members)
      .set({
        fullName,
        email: input.email || null,
        phone: input.phone || null,
        notes: input.notes || null,
        status: (input.status || "active") as "active" | "paused" | "expired",
        updatedAt: nowIso(),
      })
      .where(and(eq(members.id, id), eq(members.gymId, gymId))),
  );
  const updated = await qGet(db
      .select()
      .from(members)
      .where(and(eq(members.id, id), eq(members.gymId, gymId))),
  );
  await afterWrite("members", updated);
  return { ok: true as const };
}

export async function createPlan(input: {
  name: string;
  durationDays: number;
  price: string;
  description?: string;
  classCredits?: string;
}) {
  const name = input.name.trim();
  const durationDays = input.durationDays;
  const priceCents = await priceFromDisplay(input.price || "0");
  if (!name || !durationDays) return { error: "Name and duration required" };
  const db = await getOperationalDb();
  const ts = nowIso();
  const plan = await qOne(
    db
      .insert(plans)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        name,
        description: input.description || null,
        durationDays,
        priceCents,
        classCredits: input.classCredits ? Number(input.classCredits) : null,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("plans", plan);
  return { ok: true as const };
}

export async function updatePlan(input: {
  id: number;
  name: string;
  durationDays: number;
  price: string;
  description?: string;
  classCredits?: string;
}) {
  const { id } = input;
  const name = input.name.trim();
  const durationDays = input.durationDays;
  const priceCents = await priceFromDisplay(input.price || "0");
  if (!id || !name || !durationDays) {
    return { error: "Name and duration required" };
  }
  const db = await getOperationalDb();
  const gymId = currentGymId();
  await qRun(
    db
      .update(plans)
      .set({
        name,
        description: input.description || null,
        durationDays,
        priceCents,
        classCredits: input.classCredits ? Number(input.classCredits) : null,
        updatedAt: nowIso(),
      })
      .where(and(eq(plans.id, id), eq(plans.gymId, gymId))),
  );
  const updated = await qGet(db
      .select()
      .from(plans)
      .where(and(eq(plans.id, id), eq(plans.gymId, gymId))),
  );
  await afterWrite("plans", updated);
  return { ok: true as const };
}

export async function togglePlan(id: number, active: boolean) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  await qRun(
    db
      .update(plans)
      .set({ active: !active, updatedAt: nowIso() })
      .where(and(eq(plans.id, id), eq(plans.gymId, gymId))),
  );
  const updated = await qGet(
    db
      .select()
      .from(plans)
      .where(and(eq(plans.id, id), eq(plans.gymId, gymId))),
  );
  await afterWrite("plans", updated);
}

export async function assignSubscription(input: {
  memberId: number;
  planId: number;
  method?: string;
}) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const plan = await qGet(
    db
      .select()
      .from(plans)
      .where(and(eq(plans.id, input.planId), eq(plans.gymId, gymId))),
  );
  if (!input.memberId || !plan) return { error: "Invalid assignment" };

  const start = new Date();
  const end = addDays(start, plan.durationDays);
  const ts = nowIso();

  const sub = await qOne(
    db
      .insert(subscriptions)
      .values({
        id: newRowId(),
        gymId,
        memberId: input.memberId,
        planId: input.planId,
        status: "active",
        startDate: day(start),
        endDate: day(end),
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("subscriptions", sub);

  const payment = await qOne(db
      .insert(payments)
      .values({
        id: newRowId(),
        gymId,
        memberId: input.memberId,
        subscriptionId: sub!.id,
        amountCents: plan.priceCents,
        method: input.method || "cash",
        note: `${plan.name} · new`,
        paidAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("payments", payment);

  await qRun(
    db
      .update(members)
      .set({ status: "active", updatedAt: ts })
      .where(and(eq(members.id, input.memberId), eq(members.gymId, gymId))),
  );
  const member = await qGet(db
      .select()
      .from(members)
      .where(and(eq(members.id, input.memberId), eq(members.gymId, gymId))),
  );
  await afterWrite("members", member);

  return { ok: true as const };
}

export async function renewSubscription(input: {
  subscriptionId: number;
  method?: string;
}) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const sub = await qGet(
    db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.id, input.subscriptionId),
          eq(subscriptions.gymId, gymId),
        ),
      ),
  );
  if (!sub) return { error: "Subscription not found" };
  const plan = await qGet(
    db
      .select()
      .from(plans)
      .where(and(eq(plans.id, sub.planId), eq(plans.gymId, gymId))),
  );
  if (!plan) return { error: "Plan missing" };

  const base =
    sub.endDate > day(new Date()) ? new Date(sub.endDate) : new Date();
  const newEnd = day(addDays(base, plan.durationDays));
  const ts = nowIso();

  await qRun(
    db
      .update(subscriptions)
      .set({
        status: "active",
        endDate: newEnd,
        frozenAt: null,
        updatedAt: ts,
      })
      .where(eq(subscriptions.id, input.subscriptionId)),
  );
  const updatedSub = await qGet(
    db.select().from(subscriptions).where(eq(subscriptions.id, sub.id)),
  );
  await afterWrite("subscriptions", updatedSub);

  const payment = await qOne(
    db
      .insert(payments)
      .values({
        id: newRowId(),
        gymId,
        memberId: sub.memberId,
        subscriptionId: sub.id,
        amountCents: plan.priceCents,
        method: input.method || "cash",
        note: `${plan.name} · renew`,
        paidAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("payments", payment);

  await qRun(
    db
      .update(members)
      .set({ status: "active", updatedAt: ts })
      .where(eq(members.id, sub.memberId)),
  );
  const member = await qGet(db.select().from(members).where(eq(members.id, sub.memberId)),
  );
  await afterWrite("members", member);

  return { ok: true as const };
}

export async function freezeSubscription(input: {
  subscriptionId: number;
  freeze: boolean;
}) {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const sub = await qGet(
    db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.id, input.subscriptionId),
          eq(subscriptions.gymId, gymId),
        ),
      ),
  );
  if (!sub) return { error: "Not found" };
  const ts = nowIso();

  if (input.freeze) {
    await qRun(
      db
        .update(subscriptions)
        .set({ status: "frozen", frozenAt: day(new Date()), updatedAt: ts })
        .where(eq(subscriptions.id, input.subscriptionId)),
    );
    await qRun(
      db
        .update(members)
        .set({ status: "paused", updatedAt: ts })
        .where(eq(members.id, sub.memberId)),
    );
  } else {
    await qRun(
      db
        .update(subscriptions)
        .set({ status: "active", frozenAt: null, updatedAt: ts })
        .where(eq(subscriptions.id, input.subscriptionId)),
    );
    await qRun(
      db
        .update(members)
        .set({ status: "active", updatedAt: ts })
        .where(eq(members.id, sub.memberId)),
    );
  }
  const updatedSub = await qGet(
    db.select().from(subscriptions).where(eq(subscriptions.id, sub.id)),
  );
  const member = await qGet(
    db.select().from(members).where(eq(members.id, sub.memberId)),
  );
  await afterWrite("subscriptions", updatedSub);
  await afterWrite("members", member);
  return { ok: true as const };
}

export async function createProduct(input: {
  name: string;
  sku: string;
  price: string;
  quantity?: number;
  lowStockThreshold?: number;
}) {
  const name = input.name.trim();
  const sku = input.sku.trim();
  const priceCents = await priceFromDisplay(input.price || "0");
  const quantityOnHand = Number(input.quantity || 0);
  const lowStockThreshold = Number(input.lowStockThreshold || 5);
  if (!name || !sku) return { error: "Name and SKU required" };
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const ts = nowIso();
  const product = await qOne(
    db
      .insert(products)
      .values({
        id: newRowId(),
        gymId,
        name,
        sku,
        priceCents,
        quantityOnHand,
        lowStockThreshold,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("products", product);
  if (quantityOnHand && product) {
    const move = await qOne(db
        .insert(stockMoves)
        .values({
          id: newRowId(),
          gymId,
          productId: product.id,
          delta: quantityOnHand,
          reason: "Initial stock",
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get());
    await afterWrite("stock_moves", move);
  }
  return { ok: true as const };
}

export async function adjustStock(input: {
  productId: number;
  delta: number;
  reason?: string;
}) {
  const { productId, delta } = input;
  const reason = (input.reason || "Adjustment").trim();
  if (!productId || !delta) return { error: "Invalid adjustment" };
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const product = await qGet(db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.gymId, gymId))),
  );
  if (!product) return { error: "Product not found" };
  const next = product.quantityOnHand + delta;
  if (next < 0) return { error: "Stock cannot go negative" };
  const ts = nowIso();
  await qRun(
    db
      .update(products)
      .set({ quantityOnHand: next, updatedAt: ts })
      .where(eq(products.id, productId)),
  );
  const updated = await qGet(
    db.select().from(products).where(eq(products.id, productId)),
  );
  await afterWrite("products", updated);
  const move = await qOne(
    db
      .insert(stockMoves)
      .values({
        id: newRowId(),
        gymId,
        productId,
        delta,
        reason,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("stock_moves", move);
  return { ok: true as const };
}

export async function completeSale(input: {
  items: { productId: number; quantity: number }[];
  method?: string;
}) {
  const items = input.items;
  if (!items.length) return { error: "Cart is empty" };
  const db = await getOperationalDb();
  const gymId = currentGymId();

  const lines: {
    productId: number;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }[] = [];

  for (const item of items) {
    const product = await qGet(db
        .select()
        .from(products)
        .where(and(eq(products.id, item.productId), eq(products.gymId, gymId))),
    );
    if (!product || !product.active) return { error: "Product unavailable" };
    if (product.quantityOnHand < item.quantity) {
      return { error: `Not enough stock for ${product.name}` };
    }
    lines.push({
      productId: product.id,
      quantity: item.quantity,
      unitPriceCents: product.priceCents,
      lineTotalCents: product.priceCents * item.quantity,
    });
  }

  const totalCents = lines.reduce((s, l) => s + l.lineTotalCents, 0);
  const ts = nowIso();

  const sale = await qOne(
    db
      .insert(sales)
      .values({
        id: newRowId(),
        gymId,
        totalCents,
        method: input.method || "cash",
        note: null,
        soldAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  if (!sale) return { error: "Could not record sale" };
  await afterWrite("sales", sale);

  for (const line of lines) {
    const item = await qOne(db
        .insert(saleItems)
        .values({
          id: newRowId(),
          gymId,
          saleId: sale.id,
          productId: line.productId,
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
          lineTotalCents: line.lineTotalCents,
          updatedAt: ts,
        })
        .returning()
        .get());
    await afterWrite("sale_items", item);
    await qRun(
      db
        .update(products)
        .set({
          quantityOnHand: sql`${products.quantityOnHand} - ${line.quantity}`,
          updatedAt: ts,
        })
        .where(eq(products.id, line.productId)),
    );
    const product = await qGet(db.select().from(products).where(eq(products.id, line.productId)),
    );
    await afterWrite("products", product);
    const move = await qOne(
      db
        .insert(stockMoves)
        .values({
          id: newRowId(),
          gymId,
          productId: line.productId,
          delta: -line.quantity,
          reason: `Sale #${sale.id}`,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get());
    await afterWrite("stock_moves", move);
  }

  return { ok: true as const, saleId: sale.id };
}

export async function recordPayment(input: {
  memberId: number;
  amount: string;
  method?: string;
  note?: string;
}) {
  const memberId = input.memberId;
  const amountCents = await priceFromDisplay(input.amount || "0");
  if (!memberId || amountCents <= 0) return { error: "Invalid payment" };
  const db = await getOperationalDb();
  const ts = nowIso();
  const payment = await qOne(db
      .insert(payments)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        memberId,
        subscriptionId: null,
        amountCents,
        method: input.method || "cash",
        note: input.note || null,
        paidAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning().get());
  await afterWrite("payments", payment);
  return { ok: true as const };
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function createDeskUser(input: {
  email: string;
  password: string;
}) {
  const email = normalizeEmail(input.email);
  const password = input.password;
  if (!email || !email.includes("@")) return { error: "Enter a valid email" };
  if (password.length < MIN_PASSWORD_LENGTH) return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const existing = await qGet(
    db
      .select()
      .from(users)
      .where(and(eq(users.gymId, gymId), eq(users.email, email))),
  );
  if (existing) return { error: "That email already has an account" };
  const ts = nowIso();
  const user = await qOne(
    db
      .insert(users)
      .values({
        id: newRowId(),
        gymId,
        email,
        passwordHash: await hashPassword(password),
        role: "desk",
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get(),
  );
  await afterWrite("users", user);
  return { ok: true as const, userId: user.id };
}

export async function setDeskUserPassword(input: {
  userId: number;
  password: string;
}) {
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  }
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const user = await qGet(
    db
      .select()
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.gymId, gymId))),
  );
  if (!user) return { error: "User not found" };
  if (user.role !== "desk") return { error: "Only desk passwords can be reset here" };
  const ts = nowIso();
  await qRun(
    db
      .update(users)
      .set({
        passwordHash: await hashPassword(input.password),
        sessionVersion: user.sessionVersion + 1,
        updatedAt: ts,
      })
      .where(and(eq(users.id, user.id), eq(users.gymId, gymId))),
  );
  const updated = await qGet(
    db.select().from(users).where(eq(users.id, user.id)),
  );
  await afterWrite("users", updated);
  return { ok: true as const };
}

export async function changeCloudPassword(input: {
  userId: number;
  gymId: number;
  currentPassword: string;
  nextPassword: string;
}) {
  if (input.nextPassword.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  }
  const db = await getOperationalDb();
  const user = await qGet(
    db
      .select()
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.gymId, input.gymId))),
  );
  if (!user) return { error: "User not found" };
  const current = await checkPassword(
    input.currentPassword,
    user.passwordHash,
    legacyUserInput(user.email, input.currentPassword),
  );
  if (!current.ok) {
    return { error: "Current password is incorrect" };
  }
  const ts = nowIso();
  await qRun(
    db
      .update(users)
      .set({
        passwordHash: await hashPassword(input.nextPassword),
        sessionVersion: user.sessionVersion + 1,
        updatedAt: ts,
      })
      .where(and(eq(users.id, user.id), eq(users.gymId, user.gymId))),
  );
  const updated = await qGet(
    db.select().from(users).where(eq(users.id, user.id)),
  );
  await afterWrite("users", updated);
  return { ok: true as const };
}

export async function changeLocalPassword(input: {
  currentPassword: string;
  nextPassword: string;
}) {
  if (input.nextPassword.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  }
  if (!(await verifyPassword(input.currentPassword))) {
    return { error: "Current password is incorrect" };
  }
  await setLocalPasswordHash(await hashPassword(input.nextPassword));
  const row = await readSettingsRow();
  await afterWrite("settings", row ?? undefined);
  return { ok: true as const };
}

/** The first account of a cloud desk that has no server to sign in to. */
export async function createFirstOwner(input: {
  email: string;
  password: string;
}) {
  const email = normalizeEmail(input.email);
  if (!email || !email.includes("@")) return { error: "Enter a valid email" };
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    };
  }
  const db = await getOperationalDb();
  if (await qGet(db.select().from(users).limit(1))) {
    return { error: "This gym already has accounts" };
  }
  const ts = nowIso();
  const user = await qOne(
    db
      .insert(users)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        email,
        passwordHash: await hashPassword(input.password),
        role: "owner",
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get(),
  );
  await afterWrite("users", user);
  return { ok: true as const, userId: user.id };
}

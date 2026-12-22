import { and, eq, sql } from "drizzle-orm";
import { getOperationalDb, type AppDb } from "@/db";
import {
  charges,
  members,
  payments,
  plans,
  products,
  reminders,
  saleItems,
  sales,
  settings,
  stockMoves,
  subscriptions,
  users,
} from "@/db/schema";
import { currentGymId, readSettingsRow } from "./context";
import { qGet, qRun } from "./exec";
import { enqueueOutbox } from "./outbox";
import { newRowId } from "./ids";
import { getSettings } from "./queries";
import { recalculateStock } from "./stock";
import { mutate, UserError, withTransaction } from "./transaction";
import {
  classCredits,
  durationDays as durationSchema,
  money,
  paymentMethod,
  saleItemsInput,
  stockCount,
  stockDelta,
  valid,
} from "./validation";
import { addDays, daysBetween, gymToday } from "@/lib/dates";
import { renewalEnd, subscriptionState } from "@/lib/membership";
import { displayToUsdCents, normalizeCurrency } from "@/lib/money";
import {
  fullAmount,
  parseTendered,
  tenderedToUsdCents,
} from "@/lib/tender";
import { unknownPlaceholders } from "@/lib/reminder";
import { setLocalPasswordHash, verifyPassword } from "@/lib/auth";
import {
  MIN_PASSWORD_LENGTH,
  checkPassword,
  hashPassword,
  legacyUserInput,
} from "@/lib/password";

const nowIso = () => new Date().toISOString();

const PASSWORD_TOO_SHORT = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;

async function afterWrite(
  db: AppDb,
  entity: string,
  row: { id: number } | undefined,
) {
  if (!row) return;
  await enqueueOutbox(db, entity, row.id, row);
}

async function requireMember(db: AppDb, id: number) {
  const row = await qGet(
    db
      .select()
      .from(members)
      .where(and(eq(members.id, id), eq(members.gymId, currentGymId()))),
  );
  if (!row) throw new UserError("Member not found");
  return row;
}

async function requirePlan(db: AppDb, id: number) {
  const row = await qGet(
    db
      .select()
      .from(plans)
      .where(and(eq(plans.id, id), eq(plans.gymId, currentGymId()))),
  );
  if (!row) throw new UserError("Plan not found");
  return row;
}

async function requireSubscription(db: AppDb, id: number) {
  const row = await qGet(
    db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.id, id),
          eq(subscriptions.gymId, currentGymId()),
        ),
      ),
  );
  if (!row) throw new UserError("Subscription not found");
  return row;
}

async function today() {
  return gymToday((await getSettings()).timezone);
}

/** A price typed in the display currency, as USD cents. */
async function priceFromDisplay(value: string) {
  const s = await getSettings();
  return displayToUsdCents(valid(money, value), s.currency, s.usdToLbpRate);
}

/** Change the settings row, if there is one, and queue it for sync. */
async function updateSettings(
  values: Partial<typeof settings.$inferInsert>,
) {
  const row = await readSettingsRow();
  if (!row) return;
  await withTransaction(async (db) => {
    await qRun(
      db
        .update(settings)
        .set({ ...values, updatedAt: nowIso() })
        .where(eq(settings.id, row.id)),
    );
    await afterWrite(
      db,
      "settings",
      await qGet(db.select().from(settings).where(eq(settings.id, row.id))),
    );
  });
}

export async function setDisplayCurrency(currencyRaw: string) {
  await updateSettings({ currency: normalizeCurrency(currencyRaw) });
}

export async function setUsdToLbpRate(rateRaw: number) {
  const rate = Math.round(rateRaw);
  if (!Number.isFinite(rate) || rate < 1) {
    return { error: "Enter a valid LBP per USD rate" };
  }
  await updateSettings({ usdToLbpRate: rate });
  return { ok: true as const };
}

export async function setReminderSettings(input: {
  template: string;
  countryCode: string;
}) {
  const template = input.template.trim();
  const countryCode = input.countryCode.trim().replace(/^\+/, "");
  if (!template) return { error: "Write a message" };
  if (template.length > 500) return { error: "Keep it under 500 characters" };
  const unknown = unknownPlaceholders(template);
  if (unknown.length) {
    return { error: `Unknown placeholder: ${unknown.join(", ")}` };
  }
  if (!/^[1-9]\d{0,3}$/.test(countryCode)) {
    return { error: "Enter the country code as digits, such as 961" };
  }
  await updateSettings({
    reminderTemplate: template,
    defaultCountryCode: countryCode,
  });
  return { ok: true as const };
}

export async function recordReminder(input: {
  subscriptionId: number;
  createdBy: string;
}) {
  return mutate(async (db) => {
    const sub = await requireSubscription(db, input.subscriptionId);
    const ts = nowIso();
    const reminder = await db
      .insert(reminders)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        memberId: sub.memberId,
        subscriptionId: sub.id,
        channel: "whatsapp",
        createdBy: input.createdBy,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "reminders", reminder);
    return { ok: true as const };
  });
}

/** The storage mode belongs to this PC and is never synced. */
export async function setAppMode(mode: "local" | "cloud") {
  const row = await readSettingsRow();
  if (row) {
    await withTransaction(async (db) => {
      await qRun(
        db.update(settings).set({ mode }).where(eq(settings.id, row.id)),
      );
    });
  }
  return { ok: true as const };
}

export type PaymentInput = {
  method?: string;
  /** As typed; leave out to mean "in full". */
  amountPaid?: string;
  paidCurrency?: string;
};

/**
 * What was handed over, valued on the server with the stored rate. Amounts in
 * cents from the browser are never trusted.
 */
async function readTender(input: PaymentInput, dueCents: number) {
  const method = valid(paymentMethod, input.method || "cash");
  const rate = (await getSettings()).usdToLbpRate;
  const tenderedCurrency = normalizeCurrency(input.paidCurrency ?? "USD");
  const tenderedAmount =
    input.amountPaid === undefined
      ? fullAmount(dueCents, tenderedCurrency, rate)
      : parseTendered(input.amountPaid, tenderedCurrency);
  if (tenderedAmount === null) throw new UserError("Enter the amount paid");
  return {
    method,
    tenderedCurrency,
    tenderedAmount,
    usdToLbpRate: rate,
    amountCents: tenderedToUsdCents(
      tenderedAmount,
      tenderedCurrency,
      rate,
      dueCents,
    ),
  };
}

type Tender = Awaited<ReturnType<typeof readTender>>;

/** Ask a member for the price of a plan, and take what they paid now. */
async function chargeAndPay(
  db: AppDb,
  input: {
    memberId: number;
    subscriptionId: number;
    dueCents: number;
    tender: Tender;
    note: string;
  },
) {
  const { memberId, subscriptionId, note } = input;
  const ts = nowIso();
  if (input.dueCents) {
    const charge = await db
      .insert(charges)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        memberId,
        subscriptionId,
        amountCents: input.dueCents,
        note,
        chargedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "charges", charge);
  }
  if (input.tender.amountCents) {
    await addPayment(db, {
      memberId,
      subscriptionId,
      note,
      ...input.tender,
    });
  }
}

/** What a member owes; negative means credit. */
async function balanceOf(db: AppDb, memberId: number) {
  const total = async (table: typeof charges | typeof payments) =>
    (
      await qGet(
        db
          .select({ c: sql<number>`coalesce(sum(${table.amountCents}), 0)` })
          .from(table)
          .where(eq(table.memberId, memberId)),
      )
    )?.c ?? 0;
  return (await total(charges)) - (await total(payments));
}

/** Start a plan today, charging its price. */
async function startSubscription(
  db: AppDb,
  memberId: number,
  plan: typeof plans.$inferSelect,
  tender: Tender,
  startDate: string,
) {
  const gymId = currentGymId();
  const ts = nowIso();
  const sub = await db
    .insert(subscriptions)
    .values({
      id: newRowId(),
      gymId,
      memberId,
      planId: plan.id,
      status: "active",
      startDate,
      endDate: addDays(startDate, plan.durationDays),
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();
  await afterWrite(db, "subscriptions", sub);
  await chargeAndPay(db, {
    memberId,
    subscriptionId: sub.id,
    dueCents: plan.priceCents,
    tender,
    note: `${plan.name} · new`,
  });
}

async function addPayment(
  db: AppDb,
  input: {
    memberId: number;
    subscriptionId: number | null;
    amountCents: number;
    method: string;
    note: string | null;
    tenderedCurrency: "USD" | "LBP";
    tenderedAmount: number;
    usdToLbpRate: number;
  },
) {
  const ts = nowIso();
  const payment = await db
    .insert(payments)
    .values({
      id: newRowId(),
      gymId: currentGymId(),
      ...input,
      paidAt: ts,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();
  await afterWrite(db, "payments", payment);
}

export async function createMember(input: {
  fullName: string;
  email?: string;
  phone?: string;
  notes?: string;
  planId?: number;
} & PaymentInput) {
  const fullName = input.fullName.trim();
  if (!fullName) return { error: "Name is required" };
  const startDate = await today();

  return mutate(async (db) => {
    // Check everything before the first write.
    const plan = input.planId ? await requirePlan(db, input.planId) : null;
    if (plan && !plan.active) {
      throw new UserError("Selected plan is not available");
    }
    const tender = plan ? await readTender(input, plan.priceCents) : null;

    const ts = nowIso();
    const member = await db
      .insert(members)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        fullName,
        email: input.email || null,
        phone: input.phone || null,
        notes: input.notes || null,
        status: "active",
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "members", member);
    if (plan && tender) {
      await startSubscription(db, member.id, plan, tender, startDate);
    }
    return { ok: true as const, memberId: member.id };
  });
}

export async function updateMember(input: {
  id: number;
  fullName: string;
  email?: string;
  phone?: string;
  notes?: string;
  status?: string;
}) {
  const fullName = input.fullName.trim();
  if (!input.id || !fullName) return { error: "Invalid member" };
  return mutate(async (db) => {
    await requireMember(db, input.id);
    await qRun(
      db
        .update(members)
        .set({
          fullName,
          email: input.email || null,
          phone: input.phone || null,
          notes: input.notes || null,
          // Only a pause is set by hand; the rest follows the subscriptions.
          status: input.status === "paused" ? "paused" : "active",
          updatedAt: nowIso(),
        })
        .where(eq(members.id, input.id)),
    );
    await afterWrite(db, "members", await requireMember(db, input.id));
    return { ok: true as const };
  });
}

type PlanInput = {
  name: string;
  durationDays: number;
  price: string;
  description?: string;
  classCredits?: string;
};

async function planValues(input: PlanInput) {
  const name = input.name.trim();
  if (!name) throw new UserError("Name and duration required");
  return {
    name,
    description: input.description || null,
    durationDays: valid(durationSchema, input.durationDays),
    priceCents: await priceFromDisplay(input.price || "0"),
    classCredits: valid(classCredits, input.classCredits),
  };
}

export async function createPlan(input: PlanInput) {
  return mutate(async (db) => {
    const ts = nowIso();
    const plan = await db
      .insert(plans)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        ...(await planValues(input)),
        active: true,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "plans", plan);
    return { ok: true as const };
  });
}

export async function updatePlan(input: PlanInput & { id: number }) {
  return mutate(async (db) => {
    await requirePlan(db, input.id);
    await qRun(
      db
        .update(plans)
        .set({ ...(await planValues(input)), updatedAt: nowIso() })
        .where(eq(plans.id, input.id)),
    );
    await afterWrite(db, "plans", await requirePlan(db, input.id));
    return { ok: true as const };
  });
}

export async function togglePlan(id: number, active: boolean) {
  return mutate(async (db) => {
    await requirePlan(db, id);
    await qRun(
      db
        .update(plans)
        .set({ active: !active, updatedAt: nowIso() })
        .where(eq(plans.id, id)),
    );
    await afterWrite(db, "plans", await requirePlan(db, id));
    return { ok: true as const };
  });
}

export async function assignSubscription(
  input: { memberId: number; planId: number } & PaymentInput,
) {
  const startDate = await today();
  return mutate(async (db) => {
    await requireMember(db, input.memberId);
    const plan = await requirePlan(db, input.planId);
    const tender = await readTender(input, plan.priceCents);
    await startSubscription(db, input.memberId, plan, tender, startDate);
    return { ok: true as const };
  });
}

export async function renewSubscription(
  input: { subscriptionId: number } & PaymentInput,
) {
  const now = await today();
  return mutate(async (db) => {
    const sub = await requireSubscription(db, input.subscriptionId);
    if (sub.status === "cancelled") {
      throw new UserError("This subscription was cancelled");
    }
    const plan = await requirePlan(db, sub.planId);
    const tender = await readTender(input, plan.priceCents);

    await qRun(
      db
        .update(subscriptions)
        .set({
          status: "active",
          endDate: renewalEnd(sub, plan.durationDays, now),
          frozenAt: null,
          updatedAt: nowIso(),
        })
        .where(eq(subscriptions.id, sub.id)),
    );
    await afterWrite(
      db,
      "subscriptions",
      await requireSubscription(db, sub.id),
    );
    await chargeAndPay(db, {
      memberId: sub.memberId,
      subscriptionId: sub.id,
      dueCents: plan.priceCents,
      tender,
      note: `${plan.name} · renew`,
    });
    return { ok: true as const };
  });
}

export async function freezeSubscription(input: {
  subscriptionId: number;
  freeze: boolean;
}) {
  const now = await today();
  return mutate(async (db) => {
    const sub = await requireSubscription(db, input.subscriptionId);
    const state = subscriptionState(sub, now);
    const ts = nowIso();

    if (input.freeze) {
      if (state !== "active") {
        throw new UserError("Only an active subscription can be frozen");
      }
      await qRun(
        db
          .update(subscriptions)
          .set({ status: "frozen", frozenAt: now, updatedAt: ts })
          .where(eq(subscriptions.id, sub.id)),
      );
    } else {
      if (state !== "frozen") {
        throw new UserError("This subscription is not frozen");
      }
      const frozenDays = sub.frozenAt
        ? Math.max(0, daysBetween(sub.frozenAt, now))
        : 0;
      await qRun(
        db
          .update(subscriptions)
          .set({
            status: "active",
            frozenAt: null,
            endDate: addDays(sub.endDate, frozenDays),
            updatedAt: ts,
          })
          .where(eq(subscriptions.id, sub.id)),
      );
      // Older releases paused the member along with a freeze, writing both at
      // the same instant. A pause made by hand has its own time and stays.
      const member = await requireMember(db, sub.memberId);
      if (member.status === "paused" && member.updatedAt === sub.updatedAt) {
        await qRun(
          db
            .update(members)
            .set({ status: "active", updatedAt: ts })
            .where(eq(members.id, member.id)),
        );
        await afterWrite(db, "members", await requireMember(db, member.id));
      }
    }
    await afterWrite(
      db,
      "subscriptions",
      await requireSubscription(db, sub.id),
    );
    return { ok: true as const };
  });
}

async function addStockMove(
  db: AppDb,
  productId: number,
  delta: number,
  reason: string,
) {
  const ts = nowIso();
  const move = await db
    .insert(stockMoves)
    .values({
      id: newRowId(),
      gymId: currentGymId(),
      productId,
      delta,
      reason,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();
  await afterWrite(db, "stock_moves", move);
}

async function requireProduct(db: AppDb, id: number) {
  const row = await qGet(
    db
      .select()
      .from(products)
      .where(and(eq(products.id, id), eq(products.gymId, currentGymId()))),
  );
  if (!row) throw new UserError("Product not found");
  return row;
}

/** Recalculate a product after its movements changed, and queue it. */
async function refreshStock(db: AppDb, productId: number) {
  await recalculateStock(db, [productId]);
  await qRun(
    db
      .update(products)
      .set({ updatedAt: nowIso() })
      .where(eq(products.id, productId)),
  );
  await afterWrite(db, "products", await requireProduct(db, productId));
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
  if (!name || !sku) return { error: "Name and SKU required" };
  return mutate(async (db) => {
    const quantity = valid(stockCount, input.quantity ?? 0);
    const lowStockThreshold = valid(stockCount, input.lowStockThreshold ?? 5);
    const ts = nowIso();
    const product = await db
      .insert(products)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        name,
        sku,
        priceCents: await priceFromDisplay(input.price || "0"),
        quantityOnHand: 0,
        lowStockThreshold,
        active: true,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    // The product is queued first so it reaches the server before its moves.
    await afterWrite(db, "products", product);
    if (quantity) {
      await addStockMove(db, product.id, quantity, "Initial stock");
      await refreshStock(db, product.id);
    }
    return { ok: true as const };
  });
}

export async function adjustStock(input: {
  productId: number;
  delta: number;
  reason?: string;
}) {
  return mutate(async (db) => {
    const delta = valid(stockDelta, input.delta);
    const product = await requireProduct(db, input.productId);
    if (delta < 0 && product.quantityOnHand + delta < 0) {
      throw new UserError("Stock cannot go negative");
    }
    await addStockMove(
      db,
      product.id,
      delta,
      (input.reason || "Adjustment").trim(),
    );
    await refreshStock(db, product.id);
    return { ok: true as const };
  });
}

export async function completeSale(input: {
  items: { productId: number; quantity: number }[];
  method?: string;
  paidCurrency?: string;
}) {
  return mutate(async (db) => {
    const items = valid(saleItemsInput, input.items);

    const lines = [];
    for (const item of items) {
      const product = await requireProduct(db, item.productId);
      if (!product.active) throw new UserError("Product unavailable");
      if (product.quantityOnHand < item.quantity) {
        throw new UserError(`Not enough stock for ${product.name}`);
      }
      lines.push({
        productId: product.id,
        quantity: item.quantity,
        unitPriceCents: product.priceCents,
        lineTotalCents: product.priceCents * item.quantity,
      });
    }

    const totalCents = lines.reduce((sum, l) => sum + l.lineTotalCents, 0);
    // A sale is always paid in full.
    const { amountCents, ...tender } = await readTender(
      { method: input.method, paidCurrency: input.paidCurrency },
      totalCents,
    );
    const ts = nowIso();
    const sale = await db
      .insert(sales)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        totalCents: amountCents,
        ...tender,
        soldAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "sales", sale);

    for (const line of lines) {
      const item = await db
        .insert(saleItems)
        .values({
          id: newRowId(),
          gymId: currentGymId(),
          saleId: sale.id,
          ...line,
          updatedAt: ts,
        })
        .returning()
        .get();
      await afterWrite(db, "sale_items", item);
      await addStockMove(db, line.productId, -line.quantity, `Sale #${sale.id}`);
      await refreshStock(db, line.productId);
    }
    return { ok: true as const, saleId: sale.id };
  });
}

/** Money against what a member owes. */
export async function recordPayment(
  input: { memberId: number; note?: string } & PaymentInput,
) {
  return mutate(async (db) => {
    await requireMember(db, input.memberId);
    const due = Math.max(0, await balanceOf(db, input.memberId));
    const tender = await readTender(input, due);
    if (tender.amountCents <= 0) throw new UserError("Enter the amount paid");
    await addPayment(db, {
      memberId: input.memberId,
      subscriptionId: null,
      note: input.note || null,
      ...tender,
    });
    return { ok: true as const };
  });
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

async function addUser(
  db: AppDb,
  email: string,
  passwordHash: string,
  role: "owner" | "desk",
) {
  const ts = nowIso();
  const user = await db
    .insert(users)
    .values({
      id: newRowId(),
      gymId: currentGymId(),
      email,
      passwordHash,
      role,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();
  await afterWrite(db, "users", user);
  return user;
}

export async function createDeskUser(input: {
  email: string;
  password: string;
}) {
  const email = normalizeEmail(input.email);
  if (!email || !email.includes("@")) return { error: "Enter a valid email" };
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { error: PASSWORD_TOO_SHORT };
  }
  const passwordHash = await hashPassword(input.password);
  return mutate(async (db) => {
    const existing = await qGet(
      db
        .select()
        .from(users)
        .where(and(eq(users.gymId, currentGymId()), eq(users.email, email))),
    );
    if (existing) throw new UserError("That email already has an account");
    const user = await addUser(db, email, passwordHash, "desk");
    return { ok: true as const, userId: user.id };
  });
}

/** The first account of a cloud desk that has no server to sign in to. */
export async function createFirstOwner(input: {
  email: string;
  password: string;
}) {
  const email = normalizeEmail(input.email);
  if (!email || !email.includes("@")) return { error: "Enter a valid email" };
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { error: PASSWORD_TOO_SHORT };
  }
  const passwordHash = await hashPassword(input.password);
  return mutate(async (db) => {
    if (await qGet(db.select().from(users).limit(1))) {
      throw new UserError("This gym already has accounts");
    }
    const user = await addUser(db, email, passwordHash, "owner");
    return { ok: true as const, userId: user.id };
  });
}

async function findUser(userId: number, gymId: number) {
  return qGet(
    (await getOperationalDb())
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.gymId, gymId))),
  );
}

async function storePassword(user: typeof users.$inferSelect, hash: string) {
  await withTransaction(async (db) => {
    await qRun(
      db
        .update(users)
        .set({
          passwordHash: hash,
          sessionVersion: user.sessionVersion + 1,
          updatedAt: nowIso(),
        })
        .where(eq(users.id, user.id)),
    );
    await afterWrite(
      db,
      "users",
      await qGet(db.select().from(users).where(eq(users.id, user.id))),
    );
  });
}

export async function setDeskUserPassword(input: {
  userId: number;
  password: string;
}) {
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { error: PASSWORD_TOO_SHORT };
  }
  const user = await findUser(input.userId, currentGymId());
  if (!user) return { error: "User not found" };
  if (user.role !== "desk") {
    return { error: "Only desk passwords can be reset here" };
  }
  await storePassword(user, await hashPassword(input.password));
  return { ok: true as const };
}

export async function changeCloudPassword(input: {
  userId: number;
  gymId: number;
  currentPassword: string;
  nextPassword: string;
}) {
  if (input.nextPassword.length < MIN_PASSWORD_LENGTH) {
    return { error: PASSWORD_TOO_SHORT };
  }
  const user = await findUser(input.userId, input.gymId);
  if (!user) return { error: "User not found" };
  const current = await checkPassword(
    input.currentPassword,
    user.passwordHash,
    legacyUserInput(user.email, input.currentPassword),
  );
  if (!current.ok) return { error: "Current password is incorrect" };
  await storePassword(user, await hashPassword(input.nextPassword));
  return { ok: true as const };
}

export async function changeLocalPassword(input: {
  currentPassword: string;
  nextPassword: string;
}) {
  if (input.nextPassword.length < MIN_PASSWORD_LENGTH) {
    return { error: PASSWORD_TOO_SHORT };
  }
  if (!(await verifyPassword(input.currentPassword))) {
    return { error: "Current password is incorrect" };
  }
  await setLocalPasswordHash(await hashPassword(input.nextPassword));
  return { ok: true as const };
}

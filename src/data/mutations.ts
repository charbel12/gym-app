import { and, eq, sql, gte, inArray, lt } from "drizzle-orm";
import { getOperationalDb, type AppDb } from "@/db";
import {
  bookings,
  classSessions,
  classTypes,
  coaches,
  checkIns,
  cashExchanges,
  dayClosings,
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
  settings,
  stockMoves,
  subscriptions,
  users,
} from "@/db/schema";
import { audit, LOCAL_ACTOR, type AuditActor } from "./audit";
import { cashDay } from "./cash";
import {
  bookingsToday,
  findForCheckIn,
  judgeEntry,
  recentCheckIn,
} from "./check-in";
import { creditsUsed } from "./credits";
import {
  CLASS_COLORS,
  FREE_CANCEL_HOURS,
  HOLDS_PLACE,
  type BookingStatus,
} from "@/lib/classes";
import { newCheckInCode } from "@/lib/check-in-code";
import { capitalizeName } from "@/lib/names";
import { currentGymId, readSettingsRow } from "./context";
import { qAll, qGet, qRun } from "./exec";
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
import {
  addDays,
  gymDayRange,
  daysBetween,
  gymDate,
  gymInstant,
  gymToday,
  isDate,
} from "@/lib/dates";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/categories";
import { closingId, formatLbp, formatUsd, needsNote } from "@/lib/closing";
import { renewalEnd, subscriptionState } from "@/lib/membership";
import {
  displayToUsdCents,
  formatMoney,
  normalizeCurrency,
  usdCentsToDisplay,
} from "@/lib/money";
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
  actor: AuditActor,
  summary: string,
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
    await audit(db, actor, "settings", "settings", row.id, summary);
  });
}

export async function setDisplayCurrency(
  currencyRaw: string,
  actor: AuditActor = LOCAL_ACTOR,
) {
  const currency = normalizeCurrency(currencyRaw);
  await updateSettings({ currency }, actor, `Prices shown in ${currency}`);
}

export async function setUsdToLbpRate(
  rateRaw: number,
  actor: AuditActor = LOCAL_ACTOR,
) {
  const rate = Math.round(rateRaw);
  if (!Number.isFinite(rate) || rate < 1) {
    return { error: "Enter a valid LBP per USD rate" };
  }
  await updateSettings(
    { usdToLbpRate: rate },
    actor,
    `Exchange rate set to ${rate} LBP`,
  );
  return { ok: true as const };
}

export async function setReminderSettings(
  input: { template: string; countryCode: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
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
  await updateSettings(
    { reminderTemplate: template, defaultCountryCode: countryCode },
    actor,
    "Changed the reminder message",
  );
  return { ok: true as const };
}

export async function recordReminder(
  input: { subscriptionId: number; createdBy: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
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
    const member = await requireMember(db, sub.memberId);
    await audit(db, actor, "reminder", "members", member.id, `Opened a reminder to ${member.fullName}`);
    return { ok: true as const };
  });
}

/** The storage mode belongs to this PC and is never synced. */
export async function setAppMode(
  mode: "local" | "cloud",
  actor: AuditActor = LOCAL_ACTOR,
) {
  const row = await readSettingsRow();
  if (row) {
    await withTransaction(async (db) => {
      await qRun(
        db.update(settings).set({ mode }).where(eq(settings.id, row.id)),
      );
      await audit(db, actor, "mode", "settings", row.id, `Switched to ${mode}`);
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
    at?: string;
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
        chargedAt: input.at ?? ts,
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
      paidAt: input.at,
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
  const returned = await qGet(
    db
      .select({ c: sql<number>`coalesce(sum(${refunds.amountCents}), 0)` })
      .from(refunds)
      .where(eq(refunds.memberId, memberId)),
  );
  return (
    (await total(charges)) - (await total(payments)) + (returned?.c ?? 0)
  );
}

/** Start a plan, charging its price. `at` dates the money in the past. */
async function startSubscription(
  db: AppDb,
  memberId: number,
  plan: typeof plans.$inferSelect,
  tender: Tender,
  startDate: string,
  at?: string,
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
      creditsTotal: plan.classCredits,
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
    at,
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
    paidAt?: string;
  },
) {
  const ts = nowIso();
  const payment = await db
    .insert(payments)
    .values({
      id: newRowId(),
      gymId: currentGymId(),
      ...input,
      paidAt: input.paidAt ?? ts,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();
  await afterWrite(db, "payments", payment);
}

/** A plan starts today unless an earlier date is given. */
async function readStart(chosen?: string) {
  const now = await today();
  const startDate = chosen || now;
  if (!isDate(startDate) || startDate > now) {
    throw new UserError("Start date must be today or earlier");
  }
  const { timezone } = await getSettings();
  // Midday, so that the record falls on that date wherever it is read.
  const joinedAt =
    startDate < now ? gymInstant(startDate, "12:00", timezone) : undefined;
  return { startDate, joinedAt };
}

export async function createMember(input: {
  fullName: string;
  email?: string;
  phone?: string;
  notes?: string;
  planId?: number;
  /** For someone who joined before today. */
  startDate?: string;
  /** They paid on the start date, so today's takings do not include it. */
  paidOnStart?: boolean;
} & PaymentInput, actor: AuditActor = LOCAL_ACTOR) {
  const fullName = capitalizeName(input.fullName.trim());
  if (!fullName) return { error: "Name is required" };

  return mutate(async (db) => {
    const { startDate, joinedAt } = await readStart(input.startDate);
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
        checkInCode: newCheckInCode(),
        email: input.email || null,
        phone: input.phone || null,
        notes: input.notes || null,
        status: "active",
        createdAt: joinedAt ?? ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "members", member);
    if (plan && tender) {
      await startSubscription(
        db,
        member.id,
        plan,
        tender,
        startDate,
        input.paidOnStart ? joinedAt : undefined,
      );
    }
    await audit(db, actor, "member.create", "members", member.id, `Added ${fullName}${plan && tender ? ` on ${plan.name} from ${startDate}, paid ${formatMoney(tender.amountCents)}` : ""}`);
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
}, actor: AuditActor = LOCAL_ACTOR) {
  const fullName = capitalizeName(input.fullName.trim());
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
    await audit(db, actor, "member.update", "members", input.id, `Edited ${fullName}`);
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
  const name = capitalizeName(input.name.trim());
  if (!name) throw new UserError("Name and duration required");
  return {
    name,
    description: input.description || null,
    durationDays: valid(durationSchema, input.durationDays),
    priceCents: await priceFromDisplay(input.price || "0"),
    classCredits: valid(classCredits, input.classCredits),
  };
}

export async function createPlan(
  input: PlanInput,
  actor: AuditActor = LOCAL_ACTOR,
) {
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
    await audit(db, actor, "plan.create", "plans", plan.id, `Created plan ${plan.name} at ${formatMoney(plan.priceCents)}`);
    return { ok: true as const };
  });
}

export async function updatePlan(
  input: PlanInput & { id: number },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    await requirePlan(db, input.id);
    await qRun(
      db
        .update(plans)
        .set({ ...(await planValues(input)), updatedAt: nowIso() })
        .where(eq(plans.id, input.id)),
    );
    const plan = await requirePlan(db, input.id);
    await afterWrite(db, "plans", plan);
    await audit(db, actor, "plan.update", "plans", plan.id, `Edited plan ${plan.name}, now ${formatMoney(plan.priceCents)}`);
    return { ok: true as const };
  });
}

export async function togglePlan(
  id: number,
  active: boolean,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    await requirePlan(db, id);
    await qRun(
      db
        .update(plans)
        .set({ active: !active, updatedAt: nowIso() })
        .where(eq(plans.id, id)),
    );
    const plan = await requirePlan(db, id);
    await afterWrite(db, "plans", plan);
    await audit(db, actor, "plan.update", "plans", id, `${plan.active ? "Activated" : "Deactivated"} plan ${plan.name}`);
    return { ok: true as const };
  });
}

export async function assignSubscription(
  input: {
    memberId: number;
    planId: number;
    startDate?: string;
    paidOnStart?: boolean;
  } & PaymentInput,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const { startDate, joinedAt } = await readStart(input.startDate);
    const member = await requireMember(db, input.memberId);
    const plan = await requirePlan(db, input.planId);
    const tender = await readTender(input, plan.priceCents);
    await startSubscription(
      db,
      input.memberId,
      plan,
      tender,
      startDate,
      input.paidOnStart ? joinedAt : undefined,
    );
    await audit(db, actor, "subscription.assign", "members", member.id, `Assigned ${plan.name} to ${member.fullName} from ${startDate}, paid ${formatMoney(tender.amountCents)}`);
    return { ok: true as const };
  });
}

export async function renewSubscription(
  input: { subscriptionId: number } & PaymentInput,
  actor: AuditActor = LOCAL_ACTOR,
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
          creditsTotal:
            sub.creditsTotal === null
              ? null
              : sub.creditsTotal + (plan.classCredits ?? 0),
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
    const member = await requireMember(db, sub.memberId);
    await audit(db, actor, "subscription.renew", "members", member.id, `Renewed ${plan.name} for ${member.fullName}, paid ${formatMoney(tender.amountCents)}`);
    return { ok: true as const };
  });
}

export async function freezeSubscription(
  input: { subscriptionId: number; freeze: boolean },
  actor: AuditActor = LOCAL_ACTOR,
) {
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
    const owner = await requireMember(db, sub.memberId);
    await audit(db, actor, "subscription.freeze", "members", owner.id, `${input.freeze ? "Froze" : "Unfroze"} a subscription of ${owner.fullName}`);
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
  cost?: string;
}, actor: AuditActor = LOCAL_ACTOR) {
  const name = capitalizeName(input.name.trim());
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
        costCents: input.cost?.trim()
          ? await priceFromDisplay(input.cost)
          : null,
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
    await audit(db, actor, "product.create", "products", product.id, `Added product ${name}, ${quantity} in stock`);
    return { ok: true as const };
  });
}

export async function adjustStock(input: {
  productId: number;
  delta: number;
  reason?: string;
  /** What the gym paid for stock received. Blank records no expense. */
  amountPaid?: string;
  paidCurrency?: string;
  method?: string;
}, actor: AuditActor = LOCAL_ACTOR) {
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
    if (input.amountPaid?.trim()) {
      if (delta < 0) {
        throw new UserError("A cost only applies to stock received");
      }
      await recordExpense(
        db,
        actor,
        "Stock",
        `${product.name} +${delta}: ${(input.reason || "Delivery").trim()}`,
        input,
      );
    }
    await audit(db, actor, "stock.adjust", "products", product.id, `${product.name}: ${delta > 0 ? "+" : ""}${delta}${input.reason ? ` (${input.reason})` : ""}`);
    return { ok: true as const };
  });
}

export async function completeSale(input: {
  items: { productId: number; quantity: number }[];
  method?: string;
  paidCurrency?: string;
}, actor: AuditActor = LOCAL_ACTOR) {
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
        unitCostCents: product.costCents,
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
    await audit(db, actor, "sale", "sales", sale.id, `Sold for ${formatMoney(amountCents)} by ${tender.method}`);
    return { ok: true as const, saleId: sale.id };
  });
}

/** Money against what a member owes. */
export async function recordPayment(
  input: { memberId: number; note?: string } & PaymentInput,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const member = await requireMember(db, input.memberId);
    const due = Math.max(0, await balanceOf(db, input.memberId));
    const tender = await readTender(input, due);
    if (tender.amountCents <= 0) throw new UserError("Enter the amount paid");
    await addPayment(db, {
      memberId: input.memberId,
      subscriptionId: null,
      note: input.note || null,
      ...tender,
    });
    await audit(db, actor, "payment", "members", member.id, `Took ${formatMoney(tender.amountCents)} from ${member.fullName}`);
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

export async function createDeskUser(
  input: { email: string; password: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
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
    await audit(db, actor, "user.create", "users", user.id, `Added desk account ${email}`);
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
    await audit(db, { email, role: "owner" }, "user.create", "users", user.id, "Created the owner account");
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

async function storePassword(
  user: typeof users.$inferSelect,
  hash: string,
  actor: AuditActor,
) {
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
    await audit(db, actor, "user.password", "users", user.id, `Changed the password of ${user.email}`);
  });
}

export async function setDeskUserPassword(
  input: { userId: number; password: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { error: PASSWORD_TOO_SHORT };
  }
  const user = await findUser(input.userId, currentGymId());
  if (!user) return { error: "User not found" };
  if (user.role !== "desk") {
    return { error: "Only desk passwords can be reset here" };
  }
  await storePassword(user, await hashPassword(input.password), actor);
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
  await storePassword(user, await hashPassword(input.nextPassword), {
    email: user.email,
    role: user.role,
  });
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
  await withTransaction((db) =>
    audit(db, LOCAL_ACTOR, "user.password", "settings", null, "Changed the admin password"),
  );
  return { ok: true as const };
}

function readReason(value: string) {
  const reason = value.trim();
  if (!reason) throw new UserError("Say why the money is given back");
  return reason.slice(0, 200);
}

async function refundedSoFar(
  db: AppDb,
  sourceType: "sale" | "payment",
  sourceId: number,
) {
  const row = await qGet(
    db
      .select({ c: sql<number>`coalesce(sum(${refunds.amountCents}), 0)` })
      .from(refunds)
      .where(
        and(
          eq(refunds.sourceType, sourceType),
          eq(refunds.sourceId, sourceId),
        ),
      ),
  );
  return row?.c ?? 0;
}

export async function refundSale(
  input: {
    saleId: number;
    items: { saleItemId: number; quantity: number; restock: boolean }[];
    method?: string;
    paidCurrency?: string;
    reason: string;
  },
  actor: AuditActor = LOCAL_ACTOR,
) {
  const { timezone } = await getSettings();
  const now = await today();
  return mutate(async (db) => {
    const reason = readReason(input.reason);
    const sale = await qGet(
      db
        .select()
        .from(sales)
        .where(
          and(eq(sales.id, input.saleId), eq(sales.gymId, currentGymId())),
        ),
    );
    if (!sale) throw new UserError("Sale not found");
    if (actor.role === "desk" && gymDate(sale.soldAt, timezone) !== now) {
      throw new UserError("Only an owner can refund a sale from an earlier day");
    }

    const lines = await qAll(
      db.select().from(saleItems).where(eq(saleItems.saleId, sale.id)),
    );
    const chosen = [];
    for (const wanted of input.items) {
      if (!wanted.quantity) continue;
      const quantity = valid(stockCount, wanted.quantity);
      const line = lines.find((l) => l.id === wanted.saleItemId);
      if (!line) throw new UserError("That item is not part of this sale");
      const done = await qGet(
        db
          .select({ c: sql<number>`coalesce(sum(${refundItems.quantity}), 0)` })
          .from(refundItems)
          .where(eq(refundItems.saleItemId, line.id)),
      );
      // Count earlier entries of this request too.
      const asked = chosen
        .filter((c) => c.line.id === line.id)
        .reduce((sum, c) => sum + c.quantity, 0);
      if ((done?.c ?? 0) + asked + quantity > line.quantity) {
        throw new UserError("More than was sold cannot be refunded");
      }
      chosen.push({ line, quantity, restock: wanted.restock });
    }
    if (!chosen.length) throw new UserError("Choose what to refund");

    const amount = chosen.reduce(
      (sum, c) => sum + c.quantity * c.line.unitPriceCents,
      0,
    );
    if ((await refundedSoFar(db, "sale", sale.id)) + amount > sale.totalCents) {
      throw new UserError("More than was paid cannot be refunded");
    }
    const currency = normalizeCurrency(input.paidCurrency ?? "USD");
    const rate = (await getSettings()).usdToLbpRate;
    const ts = nowIso();
    const refund = await db
      .insert(refunds)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        sourceType: "sale",
        sourceId: sale.id,
        amountCents: amount,
        method: valid(paymentMethod, input.method || sale.method),
        tenderedCurrency: currency,
        tenderedAmount: fullAmount(amount, currency, rate),
        usdToLbpRate: rate,
        reason,
        createdBy: actor.email,
        refundedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "refunds", refund);

    for (const { line, quantity, restock } of chosen) {
      const item = await db
        .insert(refundItems)
        .values({
          id: newRowId(),
          gymId: currentGymId(),
          refundId: refund.id,
          saleItemId: line.id,
          quantity,
          restocked: restock,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get();
      await afterWrite(db, "refund_items", item);
      if (restock) {
        await addStockMove(db, line.productId, quantity, `Refund of sale #${sale.id}`);
        await refreshStock(db, line.productId);
      }
    }
    await audit(db, actor, "refund.sale", "sales", sale.id, `Refunded ${formatMoney(amount)} of a sale: ${reason}`);
    return { ok: true as const };
  });
}

export async function refundPayment(
  input: {
    paymentId: number;
    reason: string;
    cancelCharge?: boolean;
    cancelSubscription?: boolean;
  } & PaymentInput,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    if (actor.role === "desk") {
      throw new UserError("Only an owner can refund a payment");
    }
    const reason = readReason(input.reason);
    const payment = await qGet(
      db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.id, input.paymentId),
            eq(payments.gymId, currentGymId()),
          ),
        ),
    );
    if (!payment) throw new UserError("Payment not found");
    const left =
      payment.amountCents - (await refundedSoFar(db, "payment", payment.id));
    const tender = await readTender(input, left);
    if (tender.amountCents <= 0 || tender.amountCents > left) {
      throw new UserError(`At most ${formatMoney(left)} can be refunded`);
    }
    const ts = nowIso();
    const refund = await db
      .insert(refunds)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        sourceType: "payment",
        sourceId: payment.id,
        memberId: payment.memberId,
        ...tender,
        reason,
        createdBy: actor.email,
        refundedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "refunds", refund);

    if (input.cancelCharge) {
      const charge = await db
        .insert(charges)
        .values({
          id: newRowId(),
          gymId: currentGymId(),
          memberId: payment.memberId,
          subscriptionId: payment.subscriptionId,
          amountCents: -tender.amountCents,
          note: `Cancelled: ${reason}`,
          chargedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get();
      await afterWrite(db, "charges", charge);
    }
    if (input.cancelSubscription && payment.subscriptionId) {
      await qRun(
        db
          .update(subscriptions)
          .set({ status: "cancelled", frozenAt: null, updatedAt: ts })
          .where(eq(subscriptions.id, payment.subscriptionId)),
      );
      await afterWrite(
        db,
        "subscriptions",
        await requireSubscription(db, payment.subscriptionId),
      );
    }
    const member = await requireMember(db, payment.memberId);
    await audit(db, actor, "refund.payment", "members", member.id, `Refunded ${formatMoney(tender.amountCents)} to ${member.fullName}: ${reason}`);
    return { ok: true as const };
  });
}

export async function addExpense(
  input: {
    category: string;
    description: string;
    amountPaid: string;
    paidCurrency?: string;
    method?: string;
  },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const category = EXPENSE_CATEGORIES.find((c) => c === input.category);
    if (!category) throw new UserError("Choose a category");
    const description = input.description.trim();
    if (!description) throw new UserError("Say what it was for");
    await recordExpense(db, actor, category, description, input);
    return { ok: true as const };
  });
}

/** Call inside a transaction. Cash comes out of that day's drawer. */
async function recordExpense(
  db: AppDb,
  actor: AuditActor,
  category: ExpenseCategory,
  description: string,
  input: PaymentInput,
) {
  const tender = await readTender(input, 0);
  if (tender.amountCents <= 0) throw new UserError("Enter the amount paid");
  const ts = nowIso();
  const expense = await db
    .insert(expenses)
    .values({
      id: newRowId(),
      gymId: currentGymId(),
      category,
      description,
      ...tender,
      spentAt: ts,
      createdBy: actor.email,
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();
  await afterWrite(db, "expenses", expense);
  await audit(db, actor, "expense.add", "expenses", expense.id, `${category}: ${formatMoney(tender.amountCents)}, ${description}`);
}

export async function voidExpense(
  id: number,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    if (actor.role === "desk") {
      throw new UserError("Only an owner can void an expense");
    }
    const where = and(eq(expenses.id, id), eq(expenses.gymId, currentGymId()));
    const expense = await qGet(db.select().from(expenses).where(where));
    if (!expense) throw new UserError("Expense not found");
    if (expense.voidedAt) throw new UserError("Already voided");
    const ts = nowIso();
    await qRun(
      db.update(expenses).set({ voidedAt: ts, updatedAt: ts }).where(where),
    );
    await afterWrite(
      db,
      "expenses",
      await qGet(db.select().from(expenses).where(where)),
    );
    await audit(db, actor, "expense.void", "expenses", id, `Voided ${expense.category}: ${formatMoney(expense.amountCents)}`);
    return { ok: true as const };
  });
}

/**
 * Change what a product is called, sells for and costs. Past sales keep their
 * own prices, and stock changes only through `adjustStock`.
 */
export async function editProduct(
  input: {
    productId: number;
    name: string;
    sku: string;
    price: string;
    cost?: string;
    lowStockThreshold: number;
  },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    if (actor.role === "desk") {
      throw new UserError("Only an owner can edit a product");
    }
    const product = await requireProduct(db, input.productId);
    const name = capitalizeName(input.name.trim());
    const sku = input.sku.trim();
    if (!name || !sku) throw new UserError("Name and SKU required");
    if (!input.price.trim()) throw new UserError("Enter the price");
    const { currency, usdToLbpRate } = await getSettings();
    // An amount left as it was shown keeps its exact cents, which converting
    // to pounds and back could change.
    const read = async (typed: string, cents: number | null) =>
      cents !== null &&
      Number(typed) === usdCentsToDisplay(cents, currency, usdToLbpRate)
        ? cents
        : priceFromDisplay(typed);
    const priceCents = await read(input.price, product.priceCents);
    const costCents = input.cost?.trim()
      ? await read(input.cost, product.costCents)
      : null;
    const lowStockThreshold = valid(stockCount, input.lowStockThreshold);
    await qRun(
      db
        .update(products)
        .set({ name, sku, priceCents, costCents, lowStockThreshold, updatedAt: nowIso() })
        .where(eq(products.id, product.id)),
    );
    await afterWrite(db, "products", await requireProduct(db, product.id));
    const changed = [
      priceCents !== product.priceCents &&
        `price ${formatMoney(product.priceCents)} to ${formatMoney(priceCents)}`,
      costCents !== product.costCents &&
        `cost ${costCents === null ? "unknown" : formatMoney(costCents)}`,
      name !== product.name && `renamed from ${product.name}`,
    ].filter(Boolean);
    await audit(db, actor, "product.edit", "products", product.id, `Edited ${name}${changed.length ? `: ${changed.join(", ")}` : ""}`);
    return { ok: true as const };
  });
}

/** A typed cash amount, in cents or whole pounds. */
function readCash(value: string, currency: "USD" | "LBP") {
  const amount = parseTendered(value, currency);
  if (amount === null) {
    throw new UserError(`Enter the ${currency} amount, 0 if there is none`);
  }
  return amount;
}

export async function closeDay(
  input: {
    date: string;
    openingUsd: string;
    openingLbp: string;
    countedUsd: string;
    countedLbp: string;
    note?: string;
  },
  actor: AuditActor = LOCAL_ACTOR,
) {
  const { timezone, usdToLbpRate } = await getSettings();
  const now = await today();
  return mutate(async (db) => {
    const { date } = input;
    if (!isDate(date) || date > now) throw new UserError("Choose a past day");
    const id = closingId(date);
    const where = eq(dayClosings.id, id);
    const existing = await qGet(db.select().from(dayClosings).where(where));
    if (existing && !existing.reopenedAt) {
      throw new UserError("This day is already closed");
    }
    const openingUsdCents = readCash(input.openingUsd, "USD");
    const openingLbp = readCash(input.openingLbp, "LBP");
    const countedUsdCents = readCash(input.countedUsd, "USD");
    const countedLbp = readCash(input.countedLbp, "LBP");
    const day = await cashDay(db, currentGymId(), date, timezone);
    const expectedUsdCents = openingUsdCents + day.usd;
    const expectedLbp = openingLbp + day.lbp;
    const usdOff = countedUsdCents - expectedUsdCents;
    const lbpOff = countedLbp - expectedLbp;
    const note = input.note?.trim().slice(0, 500) || null;
    if (!note && needsNote(usdOff, lbpOff, usdToLbpRate)) {
      throw new UserError("Add a note explaining the difference");
    }
    const ts = nowIso();
    const values = {
      openingUsdCents,
      openingLbp,
      expectedUsdCents,
      expectedLbp,
      countedUsdCents,
      countedLbp,
      note,
      closedBy: actor.email,
      closedAt: ts,
      reopenedAt: null,
      updatedAt: ts,
    };
    if (existing) {
      await qRun(db.update(dayClosings).set(values).where(where));
    } else {
      await qRun(
        db.insert(dayClosings).values({
          id,
          gymId: currentGymId(),
          businessDate: date,
          createdAt: ts,
          ...values,
        }),
      );
    }
    await afterWrite(
      db,
      "day_closings",
      await qGet(db.select().from(dayClosings).where(where)),
    );
    await audit(db, actor, "day.close", "day_closings", id, `Closed ${date}: ${formatUsd(usdOff)} and ${formatLbp(lbpOff)} difference`);
    return { ok: true as const };
  });
}

export async function reopenDay(
  date: string,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    if (actor.role === "desk") {
      throw new UserError("Only an owner can reopen a day");
    }
    const where = eq(dayClosings.id, closingId(date));
    const existing = await qGet(db.select().from(dayClosings).where(where));
    if (!existing || existing.reopenedAt) {
      throw new UserError("That day is not closed");
    }
    const ts = nowIso();
    await qRun(
      db
        .update(dayClosings)
        .set({ reopenedAt: ts, updatedAt: ts })
        .where(where),
    );
    await afterWrite(
      db,
      "day_closings",
      await qGet(db.select().from(dayClosings).where(where)),
    );
    await audit(db, actor, "day.reopen", "day_closings", existing.id, `Reopened ${date}`);
    return { ok: true as const };
  });
}

export async function exchangeCash(
  input: { fromCurrency: string; amount: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
  const rate = (await getSettings()).usdToLbpRate;
  return mutate(async (db) => {
    const fromCurrency = normalizeCurrency(input.fromCurrency);
    const fromAmount = readCash(input.amount, fromCurrency);
    if (fromAmount <= 0) throw new UserError("Enter an amount");
    const toAmount =
      fromCurrency === "USD"
        ? fullAmount(fromAmount, "LBP", rate)
        : Math.round((fromAmount * 100) / rate);
    const ts = nowIso();
    const row = await db
      .insert(cashExchanges)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        fromCurrency,
        fromAmount,
        toAmount,
        usdToLbpRate: rate,
        exchangedAt: ts,
        createdBy: actor.email,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "cash_exchanges", row);
    const out =
      fromCurrency === "USD" ? formatUsd(fromAmount) : formatLbp(fromAmount);
    await audit(db, actor, "cash.exchange", "cash_exchanges", row.id, `Gave ${out} from the drawer in exchange`);
    return { ok: true as const };
  });
}

/** For things that change no records but still belong in the log. */
export async function noteActivity(
  actor: AuditActor,
  action: string,
  summary: string,
) {
  return mutate(async (db) => {
    await audit(db, actor, action, "system", 0, summary);
    return { ok: true as const };
  });
}

export type CheckInResult = {
  tone: "green" | "amber" | "red" | "repeat";
  title: string;
  memberId: number;
  name: string;
  notes: string[];
  renew: {
    subscriptionId: number;
    planName: string;
    priceCents: number;
    newEndDate: string;
  } | null;
};

/**
 * One scan or typed entry. `memberId` skips the search, after the desk picked
 * from several names. A reason lets staff admit someone who would be refused.
 */
export async function checkIn(
  input: { value?: string; memberId?: number; reason?: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
  const now = await today();
  const { timezone } = await getSettings();
  return mutate(async (db) => {
    const value = input.value?.trim() ?? "";
    let member: typeof members.$inferSelect;
    if (input.memberId) {
      member = await requireMember(db, input.memberId);
    } else {
      if (value.length < 2) throw new UserError("Scan a card or type a name");
      const found = await findForCheckIn(db, value);
      if (!found.length) throw new UserError("No member matches that");
      if (found.length > 1) {
        return {
          ok: true as const,
          choices: found.map((m) => ({
            id: m.id,
            name: m.fullName,
            phone: m.phone,
          })),
        };
      }
      member = found[0];
    }

    const classes = await bookingsToday(db, member.id, now, timezone);
    const entry = await judgeEntry(
      db,
      member,
      now,
      classes[0]?.subscriptionId ?? null,
    );
    const owes = await balanceOf(db, member.id);
    const reason = input.reason?.trim().slice(0, 200) || null;
    const notes: string[] = [];
    const who = { memberId: member.id, name: member.fullName };
    if (owes > 0) notes.push(`Owes ${formatMoney(owes)}`);

    if (await recentCheckIn(db, member.id, Date.now())) {
      return {
        ok: true as const,
        result: {
          ...who,
          tone: "repeat",
          title: "Already checked in",
          notes,
          renew: null,
        } satisfies CheckInResult,
      };
    }
    if (entry.refusal && !reason) {
      return {
        ok: true as const,
        result: {
          ...who,
          tone: "red",
          title: entry.refusal,
          notes,
          renew: entry.renew,
        } satisfies CheckInResult,
      };
    }

    // The booking paid for today, so the visit does not pay again.
    const creditUsed =
      !classes.length && !entry.refusal && entry.creditsLeft !== null;
    const ts = nowIso();
    const row = await db
      .insert(checkIns)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        memberId: member.id,
        subscriptionId: entry.subscription?.id ?? null,
        result: entry.refusal ? "override" : "allowed",
        reason: entry.refusal ? reason : null,
        creditUsed,
        createdBy: actor.email,
        checkedInAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "check_ins", row);
    const waiting = classes.find((c) => c.status === "booked");
    if (waiting) await setBooking(db, waiting.id, { status: "attended" });
    if (entry.refusal) {
      // Ordinary entries are their own record; an exception is also logged.
      await audit(db, actor, "checkin.override", "members", member.id, `Let ${member.fullName} in although ${entry.refusal.toLowerCase()}: ${reason}`);
      notes.unshift(`${entry.refusal}, let in: ${reason}`);
      return {
        ok: true as const,
        result: {
          ...who,
          tone: "amber",
          title: "Welcome",
          notes,
          renew: null,
        } satisfies CheckInResult,
      };
    }

    const expiring = entry.daysLeft !== null && entry.daysLeft <= 3;
    if (expiring) {
      notes.unshift(
        entry.daysLeft === 0
          ? "Expires today"
          : `Expires in ${entry.daysLeft} day${entry.daysLeft === 1 ? "" : "s"}`,
      );
    }
    if (entry.creditsLeft !== null) {
      notes.push(`Classes left: ${entry.creditsLeft - (creditUsed ? 1 : 0)}`);
    }
    return {
      ok: true as const,
      result: {
        ...who,
        tone: expiring || owes > 0 ? "amber" : "green",
        title: "Welcome",
        notes,
        renew: expiring ? entry.renew : null,
      } satisfies CheckInResult,
    };
  });
}

/** A new code for a lost card; the old one stops working at once. */
export async function replaceCheckInCode(
  memberId: number,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const member = await requireMember(db, memberId);
    await qRun(
      db
        .update(members)
        .set({ checkInCode: newCheckInCode(), updatedAt: nowIso() })
        .where(eq(members.id, member.id)),
    );
    await afterWrite(db, "members", await requireMember(db, member.id));
    await audit(db, actor, "member.code", "members", member.id, `New card code for ${member.fullName}`);
    return { ok: true as const };
  });
}

// ---- classes

async function requireRow<T>(row: T | undefined, what: string) {
  if (!row) throw new UserError(`${what} not found`);
  return row;
}

const sessionById = async (db: AppDb, id: number) =>
  requireRow(
    await qGet(
      db
        .select()
        .from(classSessions)
        .where(
          and(
            eq(classSessions.id, id),
            eq(classSessions.gymId, currentGymId()),
          ),
        ),
    ),
    "Class",
  );

const bookingById = async (db: AppDb, id: number) =>
  requireRow(
    await qGet(
      db
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, id), eq(bookings.gymId, currentGymId()))),
    ),
    "Booking",
  );

async function setBooking(
  db: AppDb,
  id: number,
  values: Partial<typeof bookings.$inferInsert>,
) {
  await qRun(
    db
      .update(bookings)
      .set({ ...values, updatedAt: nowIso() })
      .where(eq(bookings.id, id)),
  );
  await afterWrite(db, "bookings", await bookingById(db, id));
}

function ownerOnly(actor: AuditActor) {
  if (actor.role === "desk") throw new UserError("Only an owner can do this");
}

const whole = (value: unknown, name: string, max: number) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) {
    throw new UserError(`${name} must be a whole number from 1 to ${max}`);
  }
  return n;
};

/** Add a coach, or change one when `id` is given. */
export async function saveCoach(
  input: { id?: number; name: string; phone?: string; active?: boolean },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    ownerOnly(actor);
    const name = capitalizeName(input.name.trim()).slice(0, 100);
    if (!name) throw new UserError("Enter a name");
    const ts = nowIso();
    const values = {
      name,
      phone: input.phone?.trim() || null,
      active: input.active ?? true,
      updatedAt: ts,
    };
    const id = input.id || newRowId();
    if (input.id) {
      await qRun(db.update(coaches).set(values).where(eq(coaches.id, id)));
    } else {
      await qRun(
        db
          .insert(coaches)
          .values({ id, gymId: currentGymId(), createdAt: ts, ...values }),
      );
    }
    const row = await requireRow(
      await qGet(db.select().from(coaches).where(eq(coaches.id, id))),
      "Coach",
    );
    await afterWrite(db, "coaches", row);
    await audit(db, actor, "coach.save", "coaches", id, `Saved coach ${name}`);
    return { ok: true as const };
  });
}

export async function saveClassType(
  input: {
    id?: number;
    name: string;
    durationMinutes: unknown;
    capacity: unknown;
    color?: string;
    active?: boolean;
  },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    ownerOnly(actor);
    const name = capitalizeName(input.name.trim()).slice(0, 100);
    if (!name) throw new UserError("Enter a name");
    const ts = nowIso();
    const values = {
      name,
      durationMinutes: whole(input.durationMinutes, "Minutes", 600),
      capacity: whole(input.capacity, "Places", 500),
      color:
        input.color && input.color in CLASS_COLORS ? input.color : "brand",
      active: input.active ?? true,
      updatedAt: ts,
    };
    const id = input.id || newRowId();
    if (input.id) {
      await qRun(db.update(classTypes).set(values).where(eq(classTypes.id, id)));
    } else {
      await qRun(
        db
          .insert(classTypes)
          .values({ id, gymId: currentGymId(), createdAt: ts, ...values }),
      );
    }
    const row = await requireRow(
      await qGet(db.select().from(classTypes).where(eq(classTypes.id, id))),
      "Class type",
    );
    await afterWrite(db, "class_types", row);
    await audit(db, actor, "classtype.save", "class_types", id, `Saved class ${name}`);
    return { ok: true as const };
  });
}

/** One class, or the same local time every week for `weeks` weeks. */
export async function scheduleClass(
  input: {
    classTypeId: number;
    coachId?: number;
    date: string;
    time: string;
    weeks?: unknown;
  },
  actor: AuditActor = LOCAL_ACTOR,
) {
  const { timezone } = await getSettings();
  return mutate(async (db) => {
    ownerOnly(actor);
    if (!isDate(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) {
      throw new UserError("Choose a date and time");
    }
    const weeks = whole(input.weeks ?? 1, "Weeks", 52);
    const type = await requireRow(
      await qGet(
        db.select().from(classTypes).where(eq(classTypes.id, input.classTypeId)),
      ),
      "Class type",
    );
    const ts = nowIso();
    for (let week = 0; week < weeks; week++) {
      const startsAt = gymInstant(
        addDays(input.date, 7 * week),
        input.time,
        timezone,
      );
      const row = await db
        .insert(classSessions)
        .values({
          id: newRowId(),
          gymId: currentGymId(),
          classTypeId: type.id,
          coachId: input.coachId || null,
          startsAt,
          endsAt: new Date(
            Date.parse(startsAt) + type.durationMinutes * 60_000,
          ).toISOString(),
          capacity: type.capacity,
          createdAt: ts,
          updatedAt: ts,
        })
        .returning()
        .get();
      await afterWrite(db, "class_sessions", row);
    }
    await audit(db, actor, "class.schedule", "class_types", type.id, `Scheduled ${type.name} on ${input.date} at ${input.time}${weeks > 1 ? ` for ${weeks} weeks` : ""}`);
    return { ok: true as const };
  });
}

export async function cancelClass(
  sessionId: number,
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    ownerOnly(actor);
    const session = await sessionById(db, sessionId);
    if (session.cancelledAt) throw new UserError("Already cancelled");
    const ts = nowIso();
    await qRun(
      db
        .update(classSessions)
        .set({ cancelledAt: ts, updatedAt: ts })
        .where(eq(classSessions.id, session.id)),
    );
    await afterWrite(db, "class_sessions", await sessionById(db, session.id));
    await audit(db, actor, "class.cancel", "class_sessions", session.id, `Cancelled a class of ${session.startsAt.slice(0, 10)}`);
    return { ok: true as const };
  });
}

/**
 * The subscription a class would be taken on: valid on the day of the class,
 * with a credit to spare. `refusal` explains why there is none.
 */
async function classEntitlement(
  db: AppDb,
  member: typeof members.$inferSelect,
  day: string,
) {
  const subs = await qAll(
    db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.memberId, member.id))
      .orderBy(subscriptions.endDate),
  );
  const live = subs.filter((s) => s.status === "active");
  const covering = live.filter((s) => s.startDate <= day && s.endDate >= day);
  const used = await creditsUsed(
    db,
    covering.map((s) => s.id),
  );
  const chosen =
    covering.find((s) => s.creditsTotal === null) ??
    covering.find((s) => s.creditsTotal! - (used.get(s.id) ?? 0) > 0);
  const lastEnd = live.at(-1)?.endDate;
  const refusal =
    member.status === "paused"
      ? "This member is paused"
      : chosen
        ? null
        : covering.length
          ? "No classes left"
          : lastEnd && lastEnd < day
            ? `The membership ends on ${lastEnd}, before this class`
            : "No membership covers the day of this class";
  return { chosen: chosen ?? null, refusal };
}

/**
 * How a place is paid for. A visit already charged today stands in for the
 * first class of the day, so a credit is never taken twice.
 */
async function payForPlace(
  db: AppDb,
  member: typeof members.$inferSelect,
  session: typeof classSessions.$inferSelect,
  reason: string | null,
) {
  const { timezone } = await getSettings();
  const day = gymDate(session.startsAt, timezone);
  if (day === (await today())) {
    const { start, end } = gymDayRange(day, timezone);
    const visit = await qGet(
      db
        .select()
        .from(checkIns)
        .where(
          and(
            eq(checkIns.memberId, member.id),
            eq(checkIns.creditUsed, true),
            gte(checkIns.checkedInAt, start),
            lt(checkIns.checkedInAt, end),
          ),
        ),
    );
    if (visit && !(await bookingsToday(db, member.id, day, timezone)).length) {
      return {
        subscriptionId: visit.subscriptionId,
        creditUsed: false,
        status: "attended" as const,
      };
    }
  }
  const { chosen, refusal } = await classEntitlement(db, member, day);
  if (refusal && !reason) throw new UserError(refusal);
  return {
    subscriptionId: chosen?.id ?? null,
    creditUsed: !refusal && chosen!.creditsTotal !== null,
    status: "booked" as const,
    override: refusal,
  };
}

async function placesTaken(db: AppDb, sessionId: number) {
  const row = await qGet(
    db
      .select({ n: sql<number>`count(*)` })
      .from(bookings)
      .where(
        and(
          eq(bookings.sessionId, sessionId),
          inArray(bookings.status, HOLDS_PLACE),
        ),
      ),
  );
  return row?.n ?? 0;
}

export async function bookClass(
  input: { sessionId: number; memberId: number; reason?: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const session = await sessionById(db, input.sessionId);
    if (session.cancelledAt) throw new UserError("This class was cancelled");
    const member = await requireMember(db, input.memberId);
    const already = await qGet(
      db
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.sessionId, session.id),
            eq(bookings.memberId, member.id),
            sql`${bookings.status} <> 'cancelled'`,
          ),
        ),
    );
    if (already) throw new UserError(`${member.fullName} is already on the list`);
    const reason = input.reason?.trim().slice(0, 200) || null;
    const full = (await placesTaken(db, session.id)) >= session.capacity;
    let place = {
      subscriptionId: null as number | null,
      creditUsed: false,
      status: "waitlist" as BookingStatus,
      override: null as string | null | undefined,
    };
    // Waiting costs nothing; the membership is checked so as not to mislead.
    if (full) {
      const { timezone } = await getSettings();
      const { chosen, refusal } = await classEntitlement(
        db,
        member,
        gymDate(session.startsAt, timezone),
      );
      if (refusal && !reason) throw new UserError(refusal);
      place.subscriptionId = chosen?.id ?? null;
    } else {
      place = { override: null, ...(await payForPlace(db, member, session, reason)) };
    }
    const ts = nowIso();
    const row = await db
      .insert(bookings)
      .values({
        id: newRowId(),
        gymId: currentGymId(),
        sessionId: session.id,
        memberId: member.id,
        subscriptionId: place.subscriptionId,
        status: place.status,
        creditUsed: place.creditUsed,
        bookedAt: ts,
        createdAt: ts,
        updatedAt: ts,
      })
      .returning()
      .get();
    await afterWrite(db, "bookings", row);
    await audit(db, actor, "class.book", "members", member.id, `${full ? "Put on the waiting list" : "Booked"} ${member.fullName}${place.override ? ` although: ${place.override} (${reason})` : ""}`);
    return { ok: true as const, waitlisted: full };
  });
}

/** Staff confirm the person suggested when a place opens. */
export async function confirmWaiting(
  input: { bookingId: number; reason?: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const booking = await bookingById(db, input.bookingId);
    if (booking.status !== "waitlist") throw new UserError("Not waiting");
    const session = await sessionById(db, booking.sessionId);
    if (session.cancelledAt) throw new UserError("This class was cancelled");
    if ((await placesTaken(db, session.id)) >= session.capacity) {
      throw new UserError("The class is full");
    }
    const member = await requireMember(db, booking.memberId);
    const { subscriptionId, creditUsed, status } = await payForPlace(
      db,
      member,
      session,
      input.reason?.trim() || null,
    );
    await setBooking(db, booking.id, { subscriptionId, creditUsed, status });
    await audit(db, actor, "class.book", "members", member.id, `Gave ${member.fullName} a place from the waiting list`);
    return { ok: true as const };
  });
}

export async function updateBooking(
  input: { bookingId: number; status: string },
  actor: AuditActor = LOCAL_ACTOR,
) {
  return mutate(async (db) => {
    const booking = await bookingById(db, input.bookingId);
    const status = input.status as BookingStatus;
    if (!["attended", "no_show", "cancelled"].includes(status)) {
      throw new UserError("Unknown change");
    }
    if (booking.status === "cancelled") {
      throw new UserError("This booking was cancelled");
    }
    if (booking.status === "waitlist" && status !== "cancelled") {
      throw new UserError("This member does not have a place yet");
    }
    const session = await sessionById(db, booking.sessionId);
    // In time, the credit comes back; late or missed, it is gone.
    const inTime =
      Date.parse(session.startsAt) - Date.now() >=
      FREE_CANCEL_HOURS * 3_600_000;
    const creditUsed =
      status === "cancelled" && inTime ? false : booking.creditUsed;
    await setBooking(db, booking.id, { status, creditUsed });
    const member = await requireMember(db, booking.memberId);
    await audit(db, actor, "class.attendance", "members", member.id, `${member.fullName}: ${status === "cancelled" ? (inTime ? "cancelled a class" : "cancelled a class late") : status === "attended" ? "attended a class" : "missed a class"}`);
    return { ok: true as const };
  });
}

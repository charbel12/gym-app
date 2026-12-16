"use server";

import { eq, sql } from "drizzle-orm";
import { addDays, formatISO } from "date-fns";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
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
} from "@/db/schema";
import { clearSession, createSession, verifyPassword } from "@/lib/auth";
import { displayToUsdCents, normalizeCurrency } from "@/lib/money";
import { getSettings } from "@/lib/queries";

function nowIso() {
  return formatISO(new Date());
}

function day(d: Date) {
  return formatISO(d, { representation: "date" });
}

function revalidateAll() {
  revalidatePath("/", "layout");
}

export async function loginAction(formData: FormData) {
  const password = String(formData.get("password") || "");
  if (!verifyPassword(password)) {
    redirect("/login?error=" + encodeURIComponent("Incorrect password"));
  }
  await createSession();
  redirect("/");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}

export async function setDisplayCurrencyAction(formData: FormData) {
  const currency = normalizeCurrency(String(formData.get("currency") || "USD"));
  const row = getSettings();
  if (row.id) {
    db.update(settings)
      .set({ currency })
      .where(eq(settings.id, row.id))
      .run();
  } else {
    db.insert(settings)
      .values({
        gymName: "Spring Club",
        currency,
        usdToLbpRate: 89500,
        coaches: "Ghassan Kharrat|Waddad Kharrat|Karl Kharrat",
      })
      .run();
  }
  revalidateAll();
}

export async function setUsdToLbpRateAction(formData: FormData) {
  const rate = Math.max(1, Math.round(Number(formData.get("usdToLbpRate") || 0)));
  if (!rate) return { error: "Enter a valid LBP per USD rate" };
  const row = getSettings();
  if (row.id) {
    db.update(settings)
      .set({ usdToLbpRate: rate })
      .where(eq(settings.id, row.id))
      .run();
  }
  revalidateAll();
  return { ok: true };
}

function priceFromForm(formData: FormData, field = "price") {
  const s = getSettings();
  return displayToUsdCents(
    String(formData.get(field) || "0"),
    s.currency,
    s.usdToLbpRate,
  );
}

export async function createMemberAction(formData: FormData) {
  const fullName = String(formData.get("fullName") || "").trim();
  if (!fullName) return { error: "Name is required" };
  const planIdRaw = String(formData.get("planId") || "").trim();
  const planId = planIdRaw ? Number(planIdRaw) : 0;
  const method = String(formData.get("method") || "cash");
  const ts = nowIso();

  const member = db
    .insert(members)
    .values({
      fullName,
      email: String(formData.get("email") || "") || null,
      phone: String(formData.get("phone") || "") || null,
      notes: String(formData.get("notes") || "") || null,
      status: "active",
      createdAt: ts,
      updatedAt: ts,
    })
    .returning()
    .get();

  if (planId) {
    const plan = db.select().from(plans).where(eq(plans.id, planId)).get();
    if (!plan || !plan.active) {
      return { error: "Selected plan is not available" };
    }
    const start = new Date();
    const end = addDays(start, plan.durationDays);
    const sub = db
      .insert(subscriptions)
      .values({
        memberId: member.id,
        planId: plan.id,
        status: "active",
        startDate: day(start),
        endDate: day(end),
        createdAt: ts,
      })
      .returning()
      .get();
    db.insert(payments)
      .values({
        memberId: member.id,
        subscriptionId: sub.id,
        amountCents: plan.priceCents,
        method,
        note: `${plan.name} · new`,
        paidAt: ts,
        createdAt: ts,
      })
      .run();
  }

  revalidateAll();
  return { ok: true, memberId: member.id };
}

export async function updateMemberAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const fullName = String(formData.get("fullName") || "").trim();
  if (!id || !fullName) return { error: "Invalid member" };
  db.update(members)
    .set({
      fullName,
      email: String(formData.get("email") || "") || null,
      phone: String(formData.get("phone") || "") || null,
      notes: String(formData.get("notes") || "") || null,
      status: String(formData.get("status") || "active") as
        | "active"
        | "paused"
        | "expired",
      updatedAt: nowIso(),
    })
    .where(eq(members.id, id))
    .run();
  revalidateAll();
  return { ok: true };
}

export async function createPlanAction(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  const durationDays = Number(formData.get("durationDays"));
  const priceCents = priceFromForm(formData, "price");
  const classCreditsRaw = String(formData.get("classCredits") || "");
  if (!name || !durationDays) return { error: "Name and duration required" };
  db.insert(plans)
    .values({
      name,
      description: String(formData.get("description") || "") || null,
      durationDays,
      priceCents,
      classCredits: classCreditsRaw ? Number(classCreditsRaw) : null,
      active: true,
      createdAt: nowIso(),
    })
    .run();
  revalidateAll();
  return { ok: true };
}

export async function updatePlanAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const name = String(formData.get("name") || "").trim();
  const durationDays = Number(formData.get("durationDays"));
  const priceCents = priceFromForm(formData, "price");
  const classCreditsRaw = String(formData.get("classCredits") || "");
  if (!id || !name || !durationDays) {
    return { error: "Name and duration required" };
  }
  db.update(plans)
    .set({
      name,
      description: String(formData.get("description") || "") || null,
      durationDays,
      priceCents,
      classCredits: classCreditsRaw ? Number(classCreditsRaw) : null,
    })
    .where(eq(plans.id, id))
    .run();
  revalidateAll();
  return { ok: true };
}

export async function togglePlanAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const active = String(formData.get("active")) === "true";
  db.update(plans).set({ active: !active }).where(eq(plans.id, id)).run();
  revalidateAll();
}

export async function assignSubscriptionAction(formData: FormData) {
  const memberId = Number(formData.get("memberId"));
  const planId = Number(formData.get("planId"));
  const method = String(formData.get("method") || "cash");
  const plan = db.select().from(plans).where(eq(plans.id, planId)).get();
  if (!memberId || !plan) return { error: "Invalid assignment" };

  const start = new Date();
  const end = addDays(start, plan.durationDays);
  const ts = nowIso();

  const sub = db
    .insert(subscriptions)
    .values({
      memberId,
      planId,
      status: "active",
      startDate: day(start),
      endDate: day(end),
      createdAt: ts,
    })
    .returning()
    .get();

  db.insert(payments)
    .values({
      memberId,
      subscriptionId: sub.id,
      amountCents: plan.priceCents,
      method,
      note: `${plan.name} · new`,
      paidAt: ts,
      createdAt: ts,
    })
    .run();

  db.update(members)
    .set({ status: "active", updatedAt: ts })
    .where(eq(members.id, memberId))
    .run();

  revalidateAll();
  return { ok: true };
}

export async function renewSubscriptionAction(formData: FormData) {
  const subscriptionId = Number(formData.get("subscriptionId"));
  const method = String(formData.get("method") || "cash");
  const sub = db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.id, subscriptionId))
    .get();
  if (!sub) return { error: "Subscription not found" };
  const plan = db.select().from(plans).where(eq(plans.id, sub.planId)).get();
  if (!plan) return { error: "Plan missing" };

  const base =
    sub.endDate > day(new Date()) ? new Date(sub.endDate) : new Date();
  const newEnd = day(addDays(base, plan.durationDays));
  const ts = nowIso();

  db.update(subscriptions)
    .set({ status: "active", endDate: newEnd, frozenAt: null })
    .where(eq(subscriptions.id, subscriptionId))
    .run();

  db.insert(payments)
    .values({
      memberId: sub.memberId,
      subscriptionId: sub.id,
      amountCents: plan.priceCents,
      method,
      note: `${plan.name} · renew`,
      paidAt: ts,
      createdAt: ts,
    })
    .run();

  db.update(members)
    .set({ status: "active", updatedAt: ts })
    .where(eq(members.id, sub.memberId))
    .run();

  revalidateAll();
  return { ok: true };
}

export async function freezeSubscriptionAction(formData: FormData) {
  const subscriptionId = Number(formData.get("subscriptionId"));
  const freeze = String(formData.get("freeze")) === "true";
  const sub = db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.id, subscriptionId))
    .get();
  if (!sub) return { error: "Not found" };

  if (freeze) {
    db.update(subscriptions)
      .set({ status: "frozen", frozenAt: day(new Date()) })
      .where(eq(subscriptions.id, subscriptionId))
      .run();
    db.update(members)
      .set({ status: "paused", updatedAt: nowIso() })
      .where(eq(members.id, sub.memberId))
      .run();
  } else {
    db.update(subscriptions)
      .set({ status: "active", frozenAt: null })
      .where(eq(subscriptions.id, subscriptionId))
      .run();
    db.update(members)
      .set({ status: "active", updatedAt: nowIso() })
      .where(eq(members.id, sub.memberId))
      .run();
  }
  revalidateAll();
  return { ok: true };
}

export async function createProductAction(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  const sku = String(formData.get("sku") || "").trim();
  const priceCents = priceFromForm(formData, "price");
  const quantityOnHand = Number(formData.get("quantity") || 0);
  const lowStockThreshold = Number(formData.get("lowStockThreshold") || 5);
  if (!name || !sku) return { error: "Name and SKU required" };
  const ts = nowIso();
  const product = db
    .insert(products)
    .values({
      name,
      sku,
      priceCents,
      quantityOnHand,
      lowStockThreshold,
      active: true,
      createdAt: ts,
    })
    .returning()
    .get();
  if (quantityOnHand) {
    db.insert(stockMoves)
      .values({
        productId: product.id,
        delta: quantityOnHand,
        reason: "Initial stock",
        createdAt: ts,
      })
      .run();
  }
  revalidateAll();
  return { ok: true };
}

export async function adjustStockAction(formData: FormData) {
  const productId = Number(formData.get("productId"));
  const delta = Number(formData.get("delta"));
  const reason = String(formData.get("reason") || "Adjustment").trim();
  if (!productId || !delta) return { error: "Invalid adjustment" };
  const product = db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (!product) return { error: "Product not found" };
  const next = product.quantityOnHand + delta;
  if (next < 0) return { error: "Stock cannot go negative" };
  const ts = nowIso();
  db.update(products)
    .set({ quantityOnHand: next })
    .where(eq(products.id, productId))
    .run();
  db.insert(stockMoves)
    .values({ productId, delta, reason, createdAt: ts })
    .run();
  revalidateAll();
  return { ok: true };
}

export async function completeSaleAction(formData: FormData) {
  const raw = String(formData.get("items") || "[]");
  const method = String(formData.get("method") || "cash");
  let items: { productId: number; quantity: number }[] = [];
  try {
    items = JSON.parse(raw);
  } catch {
    return { error: "Invalid cart" };
  }
  if (!items.length) return { error: "Cart is empty" };

  const lines: {
    productId: number;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }[] = [];

  for (const item of items) {
    const product = db
      .select()
      .from(products)
      .where(eq(products.id, item.productId))
      .get();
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

  const sale = db
    .insert(sales)
    .values({
      totalCents,
      method,
      note: null,
      soldAt: ts,
      createdAt: ts,
    })
    .returning()
    .get();

  for (const line of lines) {
    db.insert(saleItems)
      .values({
        saleId: sale.id,
        productId: line.productId,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        lineTotalCents: line.lineTotalCents,
      })
      .run();
    db.update(products)
      .set({
        quantityOnHand: sql`${products.quantityOnHand} - ${line.quantity}`,
      })
      .where(eq(products.id, line.productId))
      .run();
    db.insert(stockMoves)
      .values({
        productId: line.productId,
        delta: -line.quantity,
        reason: `Sale #${sale.id}`,
        createdAt: ts,
      })
      .run();
  }

  revalidateAll();
  return { ok: true, saleId: sale.id };
}

export async function recordPaymentAction(formData: FormData) {
  const memberId = Number(formData.get("memberId"));
  const amountCents = priceFromForm(formData, "amount");
  const method = String(formData.get("method") || "cash");
  const note = String(formData.get("note") || "") || null;
  if (!memberId || amountCents <= 0) return { error: "Invalid payment" };
  const ts = nowIso();
  db.insert(payments)
    .values({
      memberId,
      subscriptionId: null,
      amountCents,
      method,
      note,
      paidAt: ts,
      createdAt: ts,
    })
    .run();
  revalidateAll();
  return { ok: true };
}

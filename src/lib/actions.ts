"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  clearSession,
  createCloudSession,
  createLocalSession,
  getCloudSession,
  verifyCloudUser,
  verifyPassword,
} from "@/lib/auth";
import { getAppMode } from "@/data/context";
import {
  adjustStock,
  assignSubscription,
  changeCloudPassword,
  changeLocalPassword,
  completeSale,
  createDeskUser,
  createMember,
  createPlan,
  createProduct,
  freezeSubscription,
  recordPayment,
  renewSubscription,
  setAppMode,
  setDeskUserPassword,
  setDisplayCurrency,
  setUsdToLbpRate,
  togglePlan,
  updateMember,
  updatePlan,
} from "@/data/mutations";
import { runDeskSync } from "@/data/sync";
import { isHostedProcess } from "@/db";
import { requireActor, requireOwner } from "@/lib/permissions";

function revalidateAll() {
  revalidatePath("/", "layout");
}

async function afterMutation() {
  const mode = await getAppMode();
  if (mode === "cloud" && !isHostedProcess()) {
    const session = await getCloudSession();
    const token = session
      ? (await import("@/lib/auth")).signCloudSession({
          userId: session.userId,
          gymId: session.gymId,
          email: session.email,
          role: session.role,
        })
      : null;
    await runDeskSync(token);
  }
  revalidateAll();
}

export async function loginAction(formData: FormData) {
  const mode = await getAppMode();
  if (mode === "cloud") {
    const email = String(formData.get("email") || "");
    const password = String(formData.get("password") || "");
    const user = await verifyCloudUser(email, password);
    if (!user) {
      redirect("/login?error=" + encodeURIComponent("Incorrect email or password"));
    }
    await createCloudSession({
      userId: user.id,
      gymId: user.gymId,
      email: user.email,
      role: user.role,
    });
    redirect("/");
  }

  const password = String(formData.get("password") || "");
  if (!(await verifyPassword(password))) {
    redirect("/login?error=" + encodeURIComponent("Incorrect password"));
  }
  await createLocalSession();
  redirect("/");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}

export async function setModeAction(formData: FormData) {
  if (isHostedProcess()) {
    redirect("/settings");
  }
  const owner = await requireOwner();
  if ("error" in owner) {
    redirect("/settings?error=" + encodeURIComponent(owner.error));
  }
  const mode = String(formData.get("mode") || "local") === "cloud" ? "cloud" : "local";
  await setAppMode(mode);
  await clearSession();
  revalidateAll();
  redirect("/login");
}

export async function syncNowAction() {
  const actor = await requireActor();
  if ("error" in actor) return;
  const session = await getCloudSession();
  const token = session
    ? (await import("@/lib/auth")).signCloudSession({
        userId: session.userId,
        gymId: session.gymId,
        email: session.email,
        role: session.role,
      })
    : null;
  await runDeskSync(token);
  revalidateAll();
}

export async function setDisplayCurrencyAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return;
  await setDisplayCurrency(String(formData.get("currency") || "USD"));
  await afterMutation();
}

export async function setUsdToLbpRateAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await setUsdToLbpRate(
    Math.max(1, Math.round(Number(formData.get("usdToLbpRate") || 0))),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return { ok: true };
}

export async function createMemberAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const planIdRaw = String(formData.get("planId") || "").trim();
  const result = await createMember({
    fullName: String(formData.get("fullName") || ""),
    email: String(formData.get("email") || "") || undefined,
    phone: String(formData.get("phone") || "") || undefined,
    notes: String(formData.get("notes") || "") || undefined,
    planId: planIdRaw ? Number(planIdRaw) : 0,
    method: String(formData.get("method") || "cash"),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function updateMemberAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await updateMember({
    id: Number(formData.get("id")),
    fullName: String(formData.get("fullName") || ""),
    email: String(formData.get("email") || "") || undefined,
    phone: String(formData.get("phone") || "") || undefined,
    notes: String(formData.get("notes") || "") || undefined,
    status: String(formData.get("status") || "active"),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function createPlanAction(formData: FormData) {
  const owner = await requireOwner();
  if ("error" in owner) return owner;
  const result = await createPlan({
    name: String(formData.get("name") || ""),
    durationDays: Number(formData.get("durationDays")),
    price: String(formData.get("price") || "0"),
    description: String(formData.get("description") || "") || undefined,
    classCredits: String(formData.get("classCredits") || "") || undefined,
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function updatePlanAction(formData: FormData) {
  const owner = await requireOwner();
  if ("error" in owner) return owner;
  const result = await updatePlan({
    id: Number(formData.get("id")),
    name: String(formData.get("name") || ""),
    durationDays: Number(formData.get("durationDays")),
    price: String(formData.get("price") || "0"),
    description: String(formData.get("description") || "") || undefined,
    classCredits: String(formData.get("classCredits") || "") || undefined,
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function togglePlanAction(formData: FormData) {
  const owner = await requireOwner();
  if ("error" in owner) return owner;
  await togglePlan(
    Number(formData.get("id")),
    String(formData.get("active")) === "true",
  );
  await afterMutation();
}

export async function assignSubscriptionAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await assignSubscription({
    memberId: Number(formData.get("memberId")),
    planId: Number(formData.get("planId")),
    method: String(formData.get("method") || "cash"),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function renewSubscriptionAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await renewSubscription({
    subscriptionId: Number(formData.get("subscriptionId")),
    method: String(formData.get("method") || "cash"),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function freezeSubscriptionAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await freezeSubscription({
    subscriptionId: Number(formData.get("subscriptionId")),
    freeze: String(formData.get("freeze")) === "true",
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function createProductAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await createProduct({
    name: String(formData.get("name") || ""),
    sku: String(formData.get("sku") || ""),
    price: String(formData.get("price") || "0"),
    quantity: Number(formData.get("quantity") || 0),
    lowStockThreshold: Number(formData.get("lowStockThreshold") || 5),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function adjustStockAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await adjustStock({
    productId: Number(formData.get("productId")),
    delta: Number(formData.get("delta")),
    reason: String(formData.get("reason") || "Adjustment"),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function completeSaleAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const raw = String(formData.get("items") || "[]");
  let items: { productId: number; quantity: number }[] = [];
  try {
    items = JSON.parse(raw);
  } catch {
    return { error: "Invalid cart" };
  }
  const result = await completeSale({
    items,
    method: String(formData.get("method") || "cash"),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function recordPaymentAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await recordPayment({
    memberId: Number(formData.get("memberId")),
    amount: String(formData.get("amount") || "0"),
    method: String(formData.get("method") || "cash"),
    note: String(formData.get("note") || "") || undefined,
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function createDeskUserAction(formData: FormData) {
  const owner = await requireOwner();
  if ("error" in owner) return owner;
  const mode = await getAppMode();
  if (mode !== "cloud") {
    return { error: "Desk users are only used in cloud mode" };
  }
  const result = await createDeskUser({
    email: String(formData.get("email") || ""),
    password: String(formData.get("password") || ""),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function resetDeskPasswordAction(formData: FormData) {
  const owner = await requireOwner();
  if ("error" in owner) return owner;
  const result = await setDeskUserPassword({
    userId: Number(formData.get("userId")),
    password: String(formData.get("password") || ""),
  });
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function changePasswordAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const currentPassword = String(formData.get("currentPassword") || "");
  const nextPassword = String(formData.get("nextPassword") || "");
  const mode = await getAppMode();
  if (mode === "cloud") {
    const session = actor.session;
    if (!session) return { error: "Sign in required" };
    const result = await changeCloudPassword({
      userId: session.userId,
      gymId: session.gymId,
      currentPassword,
      nextPassword,
    });
    if ("error" in result && result.error) return result;
    await afterMutation();
    return result;
  }
  const result = await changeLocalPassword({ currentPassword, nextPassword });
  if ("error" in result && result.error) return result;
  await createLocalSession();
  await afterMutation();
  return result;
}

"use server";

import {
  backupNow,
  confirmRestore,
  setSecondFolder,
} from "@/data/backup";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  clearSession,
  createCloudSession,
  createLocalSession,
  getSyncToken,
  setLocalPasswordHash,
  signInDesk,
  verifyCloudUser,
  verifyPassword,
} from "@/lib/auth";
import { MIN_PASSWORD_LENGTH, hashPassword } from "@/lib/password";
import {
  TOO_MANY_ATTEMPTS,
  clearAttempts,
  takeAttempt,
} from "@/lib/rate-limit";
import { getSetupKind } from "@/lib/setup";
import { cloudServerUrl, getAppMode } from "@/data/context";
import {
  addExpense,
  adjustStock,
  bookClass,
  cancelClass,
  confirmWaiting,
  saveClassType,
  saveCoach,
  scheduleClass,
  updateBooking,
  checkIn,
  replaceCheckInCode,
  noteActivity,
  closeDay,
  exchangeCash,
  reopenDay,
  refundPayment,
  refundSale,
  setProductCost,
  voidExpense,
  assignSubscription,
  changeCloudPassword,
  changeLocalPassword,
  completeSale,
  createDeskUser,
  createFirstOwner,
  createMember,
  createPlan,
  createProduct,
  freezeSubscription,
  recordPayment,
  recordReminder,
  renewSubscription,
  setAppMode,
  setDeskUserPassword,
  setDisplayCurrency,
  setReminderSettings,
  setUsdToLbpRate,
  togglePlan,
  updateMember,
  updatePlan,
} from "@/data/mutations";
import {
  dismissSyncRejection,
  flushDeskSync,
  runDeskSync,
} from "@/data/sync";
import { isHostedProcess } from "@/db";
import {
  requireActor,
  requireOwner,
  type Actor,
} from "@/lib/permissions";
import {
  audit,
  auditSignIn,
  LOCAL_ACTOR,
  type AuditActor,
} from "@/data/audit";
import { withTransaction } from "@/data/transaction";

function revalidateAll() {
  revalidatePath("/", "layout");
}

function paymentFields(formData: FormData) {
  const amount = formData.get("amountPaid");
  return {
    method: String(formData.get("method") || "cash"),
    amountPaid: amount === null ? undefined : String(amount),
    paidCurrency: String(formData.get("paidCurrency") || "USD"),
  };
}

function who(actor: Actor): AuditActor {
  return actor.session
    ? { email: actor.session.email, role: actor.role }
    : LOCAL_ACTOR;
}

async function afterMutation() {
  const mode = await getAppMode();
  if (mode === "cloud" && !isHostedProcess()) {
    // Read the session now; the response does not wait for the network. The
    // outbox keeps the write if this run is lost.
    const token = await getSyncToken();
    after(async () => {
      await runDeskSync(token);
    });
  }
  revalidateAll();
}

const loginError = (message: string): never =>
  redirect("/login?error=" + encodeURIComponent(message));

export async function loginAction(formData: FormData) {
  const cloud = (await getAppMode()) === "cloud";
  const email = cloud ? String(formData.get("email") || "") : "local admin";
  const password = String(formData.get("password") || "");
  const from = await headers();
  if (!takeAttempt(email, from)) loginError(TOO_MANY_ATTEMPTS);
  const wrong = () =>
    loginError(cloud ? "Incorrect email or password" : "Incorrect password");

  if (!cloud) {
    if (!(await verifyPassword(password))) wrong();
    clearAttempts(email, from);
    await createLocalSession();
    await withTransaction((db) =>
      audit(db, LOCAL_ACTOR, "sign-in", "settings", null, "Signed in"),
    );
    redirect("/");
  }

  let userId: number;
  if (cloudServerUrl()) {
    const result = await signInDesk(email, password);
    if (!result.ok) {
      if (result.reason === "limited") loginError(TOO_MANY_ATTEMPTS);
      return wrong();
    }
    userId = result.userId;
  } else {
    const user = await verifyCloudUser(email, password);
    if (!user) return wrong();
    userId = user.id;
  }
  clearAttempts(email, from);
  await createCloudSession(userId);
  await withTransaction((db) =>
    auditSignIn(db, userId),
  );
  redirect("/");
}

export async function setupAction(formData: FormData) {
  const kind = await getSetupKind();
  if (!kind) redirect("/login");
  const fail = (message: string): never =>
    redirect("/setup?error=" + encodeURIComponent(message));
  const password = String(formData.get("password") || "");
  if (password.length < MIN_PASSWORD_LENGTH) {
    fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (password !== String(formData.get("confirm") || "")) {
    fail("The two passwords are different");
  }

  if (kind === "local") {
    await setLocalPasswordHash(await hashPassword(password));
    await createLocalSession();
  } else {
    const result = await createFirstOwner({
      email: String(formData.get("email") || ""),
      password,
    });
    if ("error" in result) return fail(result.error ?? "Could not create the account");
    await createCloudSession(result.userId);
    await afterMutation();
  }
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
  await setAppMode(mode, who(owner));
  await clearSession();
  revalidateAll();
  redirect("/login");
}

export async function syncNowAction() {
  const actor = await requireActor();
  if ("error" in actor) return;
  await runDeskSync(await getSyncToken(), { force: true });
  revalidateAll();
}

export async function dismissSyncRejectionAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return;
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id < 1) return;
  await dismissSyncRejection(id);
  revalidateAll();
}

export async function setDisplayCurrencyAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return;
  await setDisplayCurrency(String(formData.get("currency") || "USD"), who(actor));
  await afterMutation();
}

export async function setUsdToLbpRateAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await setUsdToLbpRate(
    Math.max(1, Math.round(Number(formData.get("usdToLbpRate") || 0))), who(actor));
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
    ...paymentFields(formData),
  }, who(actor));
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
  }, who(actor));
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
  }, who(owner));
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
  }, who(owner));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function togglePlanAction(formData: FormData) {
  const owner = await requireOwner();
  if ("error" in owner) return owner;
  const result = await togglePlan(
    Number(formData.get("id")),
    String(formData.get("active")) === "true", who(owner));
  if ("error" in result) return result;
  await afterMutation();
}

export async function assignSubscriptionAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await assignSubscription({
    memberId: Number(formData.get("memberId")),
    planId: Number(formData.get("planId")),
    ...paymentFields(formData),
  }, who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function renewSubscriptionAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await renewSubscription({
    subscriptionId: Number(formData.get("subscriptionId")),
    ...paymentFields(formData),
  }, who(actor));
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
  }, who(actor));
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
    // An empty field means the usual 5; a typed 0 stays 0.
    cost: String(formData.get("cost") || "") || undefined,
    lowStockThreshold: Number(formData.get("lowStockThreshold") || "5"),
  }, who(actor));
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
  }, who(actor));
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
    paidCurrency: String(formData.get("paidCurrency") || "USD"),
  }, who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function recordPaymentAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await recordPayment({
    memberId: Number(formData.get("memberId")),
    ...paymentFields(formData),
    note: String(formData.get("note") || "") || undefined,
  }, who(actor));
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
  }, who(owner));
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
  }, who(owner));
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
    await createCloudSession(session.userId);
    if (cloudServerUrl()) {
      // The server ends old tokens, so send the change and sign in again. Keep
      // the old token if it did not arrive, so a later sync can still send it.
      const sent = await flushDeskSync(await getSyncToken());
      if (!sent || !(await signInDesk(session.email, nextPassword)).ok) {
        revalidateAll();
        return {
          error:
            "Saved on this PC, but not yet confirmed by the server. It will be sent on the next sync.",
        };
      }
    }
    await afterMutation();
    return result;
  }
  const result = await changeLocalPassword({ currentPassword, nextPassword });
  if ("error" in result && result.error) return result;
  await createLocalSession();
  await afterMutation();
  return result;
}

export async function reminderOpenedAction(subscriptionId: number) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await recordReminder({
    subscriptionId: Number(subscriptionId),
    createdBy: actor.session?.email ?? "Local admin",
  }, who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function setReminderSettingsAction(formData: FormData) {
  const actor = await requireOwner();
  if ("error" in actor) return actor;
  const result = await setReminderSettings({
    template: String(formData.get("template") || ""),
    countryCode: String(formData.get("countryCode") || ""),
  }, who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function refundSaleAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const items = String(formData.get("itemIds") || "")
    .split(",")
    .map(Number)
    .filter(Boolean)
    .map((saleItemId) => ({
      saleItemId,
      quantity: Number(formData.get(`quantity-${saleItemId}`) || 0),
      restock: formData.get(`restock-${saleItemId}`) === "on",
    }));
  const result = await refundSale(
    {
      saleId: Number(formData.get("saleId")),
      items,
      method: String(formData.get("method") || "cash"),
      paidCurrency: String(formData.get("paidCurrency") || "USD"),
      reason: String(formData.get("reason") || ""),
    },
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function refundPaymentAction(formData: FormData) {
  const actor = await requireOwner();
  if ("error" in actor) return actor;
  const result = await refundPayment(
    {
      paymentId: Number(formData.get("paymentId")),
      ...paymentFields(formData),
      reason: String(formData.get("reason") || ""),
      cancelCharge: formData.get("cancelCharge") === "on",
      cancelSubscription: formData.get("cancelSubscription") === "on",
    },
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function addExpenseAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await addExpense(
    {
      category: String(formData.get("category") || ""),
      description: String(formData.get("description") || ""),
      ...paymentFields(formData),
      amountPaid: String(formData.get("amountPaid") || ""),
    },
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function voidExpenseAction(formData: FormData) {
  const actor = await requireOwner();
  if ("error" in actor) return actor;
  const result = await voidExpense(Number(formData.get("id")), who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function setProductCostAction(formData: FormData) {
  const actor = await requireOwner();
  if ("error" in actor) return actor;
  const result = await setProductCost(
    {
      productId: Number(formData.get("productId")),
      cost: String(formData.get("cost") || ""),
    },
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function closeDayAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const field = (name: string) => String(formData.get(name) ?? "");
  const result = await closeDay(
    {
      date: field("date"),
      openingUsd: field("openingUsd"),
      openingLbp: field("openingLbp"),
      countedUsd: field("countedUsd"),
      countedLbp: field("countedLbp"),
      note: field("note"),
    },
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function reopenDayAction(formData: FormData) {
  const actor = await requireOwner();
  if ("error" in actor) return actor;
  const result = await reopenDay(String(formData.get("date")), who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

export async function exchangeCashAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await exchangeCash(
    {
      fromCurrency: String(formData.get("fromCurrency") || "LBP"),
      amount: String(formData.get("amount") || ""),
    },
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

/** Backups belong to this PC, so there are none on the hosted app. */
async function requireBackupOwner() {
  if (isHostedProcess()) return { error: "Not available online" } as const;
  return requireOwner();
}

export async function backupNowAction() {
  const actor = await requireBackupOwner();
  if ("error" in actor) return actor;
  try {
    await backupNow();
  } catch (error) {
    console.error("Backup failed:", error);
    return { error: "The backup failed. Check the disk has room." };
  }
  await noteActivity(who(actor), "backup.create", "Made a backup");
  revalidatePath("/settings/backups");
  return { ok: true };
}

export async function setBackupFolderAction(formData: FormData) {
  const actor = await requireBackupOwner();
  if ("error" in actor) return actor;
  const folder = String(formData.get("folder") || "").trim();
  const error = setSecondFolder(folder);
  if (error) return { error };
  await noteActivity(
    who(actor),
    "backup.folder",
    folder ? "Chose a second backup folder" : "Removed the second backup folder",
  );
  revalidatePath("/settings/backups");
  return { ok: true };
}

export async function confirmRestoreAction(formData: FormData) {
  const actor = await requireBackupOwner();
  if ("error" in actor) return actor;
  if ((await getAppMode()) !== "local") {
    return { error: "Restore works in Local only mode" };
  }
  if (formData.get("confirm") !== "RESTORE") {
    return { error: "Type RESTORE to confirm" };
  }
  await noteActivity(who(actor), "backup.restore", "Asked to restore a backup");
  try {
    await confirmRestore();
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Restore failed",
    };
  }
  revalidatePath("/settings/backups");
  return { ok: true };
}

export async function checkInAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await checkIn(
    {
      value: String(formData.get("value") || ""),
      memberId: Number(formData.get("memberId")) || undefined,
      reason: String(formData.get("reason") || ""),
    },
    who(actor),
  );
  if ("result" in result) await afterMutation();
  return result;
}

export async function replaceCodeAction(formData: FormData) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await replaceCheckInCode(
    Number(formData.get("memberId")),
    who(actor),
  );
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

/** Run a class change for whoever is signed in; the data layer checks the role. */
async function classAction<Result extends object>(
  work: (actor: ReturnType<typeof who>) => Promise<Result>,
) {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  const result = await work(who(actor));
  if ("error" in result && result.error) return result;
  await afterMutation();
  return result;
}

const text = (formData: FormData, name: string) =>
  String(formData.get(name) || "");
const id = (formData: FormData, name: string) =>
  Number(formData.get(name)) || 0;

export async function saveCoachAction(formData: FormData) {
  return classAction((actor) =>
    saveCoach(
      {
        id: id(formData, "id") || undefined,
        name: text(formData, "name"),
        phone: text(formData, "phone"),
        active: formData.get("active") !== null,
      },
      actor,
    ),
  );
}

export async function saveClassTypeAction(formData: FormData) {
  return classAction((actor) =>
    saveClassType(
      {
        id: id(formData, "id") || undefined,
        name: text(formData, "name"),
        durationMinutes: formData.get("durationMinutes"),
        capacity: formData.get("capacity"),
        color: text(formData, "color"),
        active: formData.get("active") !== null,
      },
      actor,
    ),
  );
}

export async function scheduleClassAction(formData: FormData) {
  return classAction((actor) =>
    scheduleClass(
      {
        classTypeId: id(formData, "classTypeId"),
        coachId: id(formData, "coachId") || undefined,
        date: text(formData, "date"),
        time: text(formData, "time"),
        weeks: formData.get("weeks") || 1,
      },
      actor,
    ),
  );
}

export async function cancelClassAction(formData: FormData) {
  return classAction((actor) => cancelClass(id(formData, "sessionId"), actor));
}

export async function bookClassAction(formData: FormData) {
  return classAction((actor) =>
    bookClass(
      {
        sessionId: id(formData, "sessionId"),
        memberId: id(formData, "memberId"),
        reason: text(formData, "reason"),
      },
      actor,
    ),
  );
}

export async function confirmWaitingAction(formData: FormData) {
  return classAction((actor) =>
    confirmWaiting(
      { bookingId: id(formData, "bookingId"), reason: text(formData, "reason") },
      actor,
    ),
  );
}

export async function updateBookingAction(formData: FormData) {
  return classAction((actor) =>
    updateBooking(
      {
        bookingId: id(formData, "bookingId"),
        status: text(formData, "status"),
      },
      actor,
    ),
  );
}

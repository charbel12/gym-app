import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import {
  DEFAULT_COUNTRY_CODE,
  DEFAULT_REMINDER_TEMPLATE,
} from "../lib/reminder";

export const gyms = sqliteTable("gyms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  mode: text("mode", { enum: ["local", "cloud"] })
    .notNull()
    .default("local"),
  createdAt: text("created_at").notNull(),
});

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .references(() => gyms.id),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["owner", "desk"] })
    .notNull()
    .default("desk"),
  /** Raised on a password or role change; older sessions stop working. */
  sessionVersion: integer("session_version").notNull().default(0),
  /** This device only: last successful server sign-in, for offline use. */
  localLoginAt: text("local_login_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  gymName: text("gym_name").notNull().default("Spring Club"),
  currency: text("currency").notNull().default("USD"),
  /** How many LBP equal 1 USD (display conversion; amounts stored as USD cents). */
  usdToLbpRate: integer("usd_to_lbp_rate").notNull().default(89500),
  /** The gym's calendar day follows this IANA zone. */
  timezone: text("timezone").notNull().default("Asia/Beirut"),
  coaches: text("coaches")
    .notNull()
    .default("Ghassan Kharrat|Waddad Kharrat|Karl Kharrat"),
  reminderTemplate: text("reminder_template")
    .notNull()
    .default(DEFAULT_REMINDER_TEMPLATE),
  defaultCountryCode: text("default_country_code")
    .notNull()
    .default(DEFAULT_COUNTRY_CODE),
  adminPasswordHash: text("admin_password_hash"),
  sessionVersion: integer("session_version").notNull().default(0),
  mode: text("mode", { enum: ["local", "cloud"] })
    .notNull()
    .default("local"),
  updatedAt: text("updated_at").notNull().default(""),
});

export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  fullName: text("full_name").notNull(),
  /** On the member's card. Not the row id, which could be guessed. */
  checkInCode: text("check_in_code"),
  email: text("email"),
  phone: text("phone"),
  notes: text("notes"),
  status: text("status", {
    enum: ["active", "paused", "expired"],
  })
    .notNull()
    .default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const plans = sqliteTable("plans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  name: text("name").notNull(),
  description: text("description"),
  durationDays: integer("duration_days").notNull(),
  priceCents: integer("price_cents").notNull(),
  classCredits: integer("class_credits"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const subscriptions = sqliteTable("subscriptions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  planId: integer("plan_id")
    .notNull()
    .references(() => plans.id),
  /** Class credits bought; null means unlimited. */
  creditsTotal: integer("credits_total"),
  status: text("status", {
    enum: ["active", "frozen", "expired", "cancelled"],
  })
    .notNull()
    .default("active"),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  frozenAt: text("frozen_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

/** What a member was asked to pay. Balance = charges - payments. */
export const charges = sqliteTable("charges", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  subscriptionId: integer("subscription_id").references(() => subscriptions.id),
  amountCents: integer("amount_cents").notNull(),
  note: text("note"),
  chargedAt: text("charged_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  subscriptionId: integer("subscription_id").references(() => subscriptions.id),
  amountCents: integer("amount_cents").notNull(),
  method: text("method").notNull().default("cash"),
  note: text("note"),
  /** What was handed over. Null on rows from before this was recorded. */
  tenderedCurrency: text("tendered_currency", { enum: ["USD", "LBP"] }),
  /** USD cents, or whole pounds. */
  tenderedAmount: integer("tendered_amount"),
  usdToLbpRate: integer("usd_to_lbp_rate"),
  paidAt: text("paid_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  name: text("name").notNull(),
  sku: text("sku").notNull(),
  priceCents: integer("price_cents").notNull(),
  /** What one unit costs the gym, when known. */
  costCents: integer("cost_cents"),
  quantityOnHand: integer("quantity_on_hand").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const stockMoves = sqliteTable("stock_moves", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const sales = sqliteTable("sales", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  totalCents: integer("total_cents").notNull(),
  method: text("method").notNull().default("cash"),
  note: text("note"),
  /** What was handed over. Null on rows from before this was recorded. */
  tenderedCurrency: text("tendered_currency", { enum: ["USD", "LBP"] }),
  /** USD cents, or whole pounds. */
  tenderedAmount: integer("tendered_amount"),
  usdToLbpRate: integer("usd_to_lbp_rate"),
  soldAt: text("sold_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const saleItems = sqliteTable("sale_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  saleId: integer("sale_id")
    .notNull()
    .references(() => sales.id),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id),
  quantity: integer("quantity").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  lineTotalCents: integer("line_total_cents").notNull(),
  /** The product's cost at the time of the sale. */
  unitCostCents: integer("unit_cost_cents"),
  updatedAt: text("updated_at").notNull().default(""),
});

/** A WhatsApp message someone opened; the app cannot know if it was sent. */
export const reminders = sqliteTable("reminders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  subscriptionId: integer("subscription_id")
    .notNull()
    .references(() => subscriptions.id),
  channel: text("channel").notNull().default("whatsapp"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

/** Money given back. A sale or payment is never edited or deleted. */
export const refunds = sqliteTable("refunds", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  sourceType: text("source_type", { enum: ["sale", "payment"] }).notNull(),
  sourceId: integer("source_id").notNull(),
  /** Set for a payment refund, so it counts in the member's balance. */
  memberId: integer("member_id").references(() => members.id),
  amountCents: integer("amount_cents").notNull(),
  method: text("method").notNull().default("cash"),
  tenderedCurrency: text("tendered_currency", { enum: ["USD", "LBP"] }),
  tenderedAmount: integer("tendered_amount"),
  usdToLbpRate: integer("usd_to_lbp_rate"),
  reason: text("reason").notNull(),
  createdBy: text("created_by").notNull(),
  refundedAt: text("refunded_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const refundItems = sqliteTable("refund_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  refundId: integer("refund_id")
    .notNull()
    .references(() => refunds.id),
  saleItemId: integer("sale_item_id")
    .notNull()
    .references(() => saleItems.id),
  quantity: integer("quantity").notNull(),
  restocked: integer("restocked", { mode: "boolean" }).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const expenses = sqliteTable("expenses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  category: text("category").notNull(),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  method: text("method").notNull().default("cash"),
  tenderedCurrency: text("tendered_currency", { enum: ["USD", "LBP"] }),
  tenderedAmount: integer("tendered_amount"),
  usdToLbpRate: integer("usd_to_lbp_rate"),
  spentAt: text("spent_at").notNull(),
  createdBy: text("created_by").notNull(),
  /** A mistake is voided, never deleted. */
  voidedAt: text("voided_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  actorEmail: text("actor_email").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id"),
  summary: text("summary").notNull(),
  createdAt: text("created_at").notNull(),
});

/** The end-of-day count. The id is the date, such as 20261222. */
export const dayClosings = sqliteTable("day_closings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  businessDate: text("business_date").notNull(),
  openingUsdCents: integer("opening_usd_cents").notNull(),
  openingLbp: integer("opening_lbp").notNull(),
  expectedUsdCents: integer("expected_usd_cents").notNull(),
  expectedLbp: integer("expected_lbp").notNull(),
  countedUsdCents: integer("counted_usd_cents").notNull(),
  countedLbp: integer("counted_lbp").notNull(),
  note: text("note"),
  closedBy: text("closed_by").notNull(),
  closedAt: text("closed_at").notNull(),
  reopenedAt: text("reopened_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

/** Money moved between the two drawers, as when giving change. */
export const cashExchanges = sqliteTable("cash_exchanges", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  fromCurrency: text("from_currency", { enum: ["USD", "LBP"] }).notNull(),
  /** Cents for dollars, whole pounds for pounds. */
  fromAmount: integer("from_amount").notNull(),
  toAmount: integer("to_amount").notNull(),
  usdToLbpRate: integer("usd_to_lbp_rate").notNull(),
  exchangedAt: text("exchanged_at").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const checkIns = sqliteTable("check_ins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  subscriptionId: integer("subscription_id"),
  result: text("result", { enum: ["allowed", "override"] }).notNull(),
  reason: text("reason"),
  creditUsed: integer("credit_used", { mode: "boolean" }).notNull(),
  createdBy: text("created_by").notNull(),
  checkedInAt: text("checked_in_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const coaches = sqliteTable("coaches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  name: text("name").notNull(),
  phone: text("phone"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const classTypes = sqliteTable("class_types", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  name: text("name").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  capacity: integer("capacity").notNull(),
  color: text("color").notNull().default("brand"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const classSessions = sqliteTable("class_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  classTypeId: integer("class_type_id")
    .notNull()
    .references(() => classTypes.id),
  coachId: integer("coach_id").references(() => coaches.id),
  startsAt: text("starts_at").notNull(),
  endsAt: text("ends_at").notNull(),
  capacity: integer("capacity").notNull(),
  cancelledAt: text("cancelled_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const bookings = sqliteTable("bookings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .default(1)
    .references(() => gyms.id),
  sessionId: integer("session_id")
    .notNull()
    .references(() => classSessions.id),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  subscriptionId: integer("subscription_id"),
  status: text("status", {
    enum: ["booked", "waitlist", "attended", "no_show", "cancelled"],
  }).notNull(),
  creditUsed: integer("credit_used", { mode: "boolean" }).notNull(),
  bookedAt: text("booked_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull().default(""),
});

export const syncOutbox = sqliteTable("sync_outbox", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .references(() => gyms.id),
  entity: text("entity").notNull(),
  entityId: integer("entity_id").notNull(),
  op: text("op", { enum: ["upsert", "delete"] })
    .notNull()
    .default("upsert"),
  payload: text("payload").notNull(),
  createdAt: text("created_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
});

export const syncState = sqliteTable("sync_state", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id")
    .notNull()
    .references(() => gyms.id),
  pullCursor: text("pull_cursor"),
  lastSyncAt: text("last_sync_at"),
  lastError: text("last_error"),
  status: text("status", {
    enum: ["idle", "synced", "pending", "error", "offline"],
  })
    .notNull()
    .default("idle"),
  hostedKind: text("hosted_kind", { enum: ["turso", "mock"] })
    .notNull()
    .default("mock"),
});

export const BUSINESS_TABLES = [
  "settings",
  "members",
  "plans",
  "subscriptions",
  "charges",
  "payments",
  "products",
  "stock_moves",
  "sales",
  "sale_items",
  "refunds",
  "refund_items",
  "expenses",
  "reminders",
  "audit_log",
  "day_closings",
  "cash_exchanges",
  "check_ins",
  "coaches",
  "class_types",
  "class_sessions",
  "bookings",
  "users",
] as const;

export type BusinessTable = (typeof BUSINESS_TABLES)[number];

/** Server only: the order in which rows changed. Never synced. */
export const syncLog = sqliteTable("sync_log", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id").notNull(),
  createdAt: text("created_at").notNull(),
});

/** Desk only: changes the server would not take, until dismissed. */
export const syncRejections = sqliteTable("sync_rejections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymId: integer("gym_id").notNull(),
  entity: text("entity").notNull(),
  entityId: integer("entity_id").notNull(),
  reason: text("reason").notNull(),
  createdAt: text("created_at").notNull(),
});

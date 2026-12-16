import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  gymName: text("gym_name").notNull().default("Spring Club"),
  currency: text("currency").notNull().default("USD"),
  /** How many LBP equal 1 USD (display conversion; amounts stored as USD cents). */
  usdToLbpRate: integer("usd_to_lbp_rate").notNull().default(89500),
  coaches: text("coaches")
    .notNull()
    .default("Ghassan Kharrat|Waddad Kharrat|Karl Kharrat"),
  adminPasswordHash: text("admin_password_hash"),
});

export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  fullName: text("full_name").notNull(),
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
  name: text("name").notNull(),
  description: text("description"),
  durationDays: integer("duration_days").notNull(),
  priceCents: integer("price_cents").notNull(),
  classCredits: integer("class_credits"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const subscriptions = sqliteTable("subscriptions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  planId: integer("plan_id")
    .notNull()
    .references(() => plans.id),
  status: text("status", {
    enum: ["active", "frozen", "expired", "cancelled"],
  })
    .notNull()
    .default("active"),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  frozenAt: text("frozen_at"),
  createdAt: text("created_at").notNull(),
});

export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  memberId: integer("member_id")
    .notNull()
    .references(() => members.id),
  subscriptionId: integer("subscription_id").references(() => subscriptions.id),
  amountCents: integer("amount_cents").notNull(),
  method: text("method").notNull().default("cash"),
  note: text("note"),
  paidAt: text("paid_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sku: text("sku").notNull(),
  priceCents: integer("price_cents").notNull(),
  quantityOnHand: integer("quantity_on_hand").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const stockMoves = sqliteTable("stock_moves", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  createdAt: text("created_at").notNull(),
});

export const sales = sqliteTable("sales", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  totalCents: integer("total_cents").notNull(),
  method: text("method").notNull().default("cash"),
  note: text("note"),
  soldAt: text("sold_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const saleItems = sqliteTable("sale_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  saleId: integer("sale_id")
    .notNull()
    .references(() => sales.id),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id),
  quantity: integer("quantity").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  lineTotalCents: integer("line_total_cents").notNull(),
});

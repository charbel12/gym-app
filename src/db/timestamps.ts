/** Columns that hold an instant. All are stored as UTC ISO strings. */
export const TIMESTAMP_COLUMNS: Record<string, string[]> = {
  gyms: ["created_at"],
  users: ["created_at", "updated_at", "local_login_at"],
  settings: ["updated_at"],
  members: ["created_at", "updated_at"],
  plans: ["created_at", "updated_at"],
  subscriptions: ["created_at", "updated_at"],
  payments: ["paid_at", "created_at", "updated_at"],
  products: ["created_at", "updated_at"],
  stock_moves: ["created_at", "updated_at"],
  sales: ["sold_at", "created_at", "updated_at"],
  sale_items: ["updated_at"],
  sync_outbox: ["created_at"],
  sync_state: ["last_sync_at"],
};

/** Older releases wrote local time with an offset. */
export const HAS_OFFSET = "*[+-][0-9][0-9]:[0-9][0-9]";

export function toUtc(value: unknown) {
  if (typeof value !== "string" || !/[+-]\d{2}:\d{2}$/.test(value)) {
    return value;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString();
}

import { and, asc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { getOperationalDb } from "@/db";
import {
  expenses,
  members,
  payments,
  products,
  refunds,
  saleItems,
  sales,
} from "@/db/schema";
import { addDays, gymDate, gymDayRange, isDate } from "@/lib/dates";
import { currentGymId } from "./context";
import { qAll } from "./exec";
import { getSettings, getToday, likePattern, memberCondition, MEMBER_FILTERS } from "./queries";

export const EXPORTS = [
  "members",
  "payments",
  "sales",
  "stock",
  "ledger",
] as const;
export type ExportKind = (typeof EXPORTS)[number];

type Row = (string | number | null)[];
const CHUNK = 500;
const usd = (cents: number) => cents / 100;
/** Pounds are whole; dollars are stored in cents. */
const handed = (currency: string | null, amount: number | null) =>
  amount === null ? null : currency === "LBP" ? amount : amount / 100;

async function* paged<T>(load: (offset: number) => Promise<T[]>) {
  for (let offset = 0; ; offset += CHUNK) {
    const rows = await load(offset);
    yield* rows;
    if (rows.length < CHUNK) return;
  }
}

export async function exportRows(
  kind: ExportKind,
  params: URLSearchParams,
): Promise<{ header: string[]; rows: AsyncGenerator<Row> }> {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const { timezone } = await getSettings();
  const today = await getToday();
  const given = (name: string, fallback: string) => {
    const value = params.get(name) ?? undefined;
    return isDate(value) ? value : fallback;
  };
  const from = given("from", addDays(today, -30));
  const to = given("to", today);
  const start = gymDayRange(from, timezone).start;
  const end = gymDayRange(to, timezone).end;
  const day = (at: string) => gymDate(at, timezone);
  const tender = ["Handed currency", "Handed amount"];

  if (kind === "members") {
    const filter =
      MEMBER_FILTERS.find((f) => f === params.get("filter")) ?? "all";
    const term = params.get("q")?.trim();
    const pattern = term ? likePattern(term) : "";
    return {
      header: ["Name", "Phone", "Email", "Joined"],
      rows: (async function* () {
        for await (const m of paged((offset) =>
          qAll(
            db
              .select()
              .from(members)
              .where(
                and(
                  eq(members.gymId, gymId),
                  memberCondition(filter, today),
                  term
                    ? or(
                        sql`${members.fullName} like ${pattern} escape '\\'`,
                        sql`${members.email} like ${pattern} escape '\\'`,
                        sql`${members.phone} like ${pattern} escape '\\'`,
                      )
                    : undefined,
                ),
              )
              .orderBy(asc(members.fullName), asc(members.id))
              .limit(CHUNK)
              .offset(offset),
          ),
        )) {
          yield [m.fullName, m.phone, m.email, day(m.createdAt)];
        }
      })(),
    };
  }

  const paymentRows = () =>
    paged((offset) =>
      qAll(
        db
          .select({ p: payments, member: members.fullName })
          .from(payments)
          .innerJoin(members, eq(payments.memberId, members.id))
          .where(
            and(
              eq(payments.gymId, gymId),
              gte(payments.paidAt, start),
              lt(payments.paidAt, end),
            ),
          )
          .orderBy(asc(payments.paidAt), asc(payments.id))
          .limit(CHUNK)
          .offset(offset),
      ),
    );
  const saleRows = () =>
    paged(async (offset) => {
      const found = await qAll(
        db
          .select()
          .from(sales)
          .where(
            and(
              eq(sales.gymId, gymId),
              gte(sales.soldAt, start),
              lt(sales.soldAt, end),
            ),
          )
          .orderBy(asc(sales.soldAt), asc(sales.id))
          .limit(CHUNK)
          .offset(offset),
      );
      const items = found.length
        ? await qAll(
            db
              .select({
                saleId: saleItems.saleId,
                name: products.name,
                quantity: saleItems.quantity,
              })
              .from(saleItems)
              .innerJoin(products, eq(saleItems.productId, products.id))
              .where(
                inArray(
                  saleItems.saleId,
                  found.map((s) => s.id),
                ),
              ),
          )
        : [];
      return found.map((s) => ({
        ...s,
        items: items
          .filter((i) => i.saleId === s.id)
          .map((i) => `${i.name} x${i.quantity}`)
          .join(", "),
      }));
    });

  if (kind === "payments") {
    return {
      header: ["Date", "Member", "USD", "Method", "Note", ...tender],
      rows: (async function* () {
        for await (const { p, member } of paymentRows()) {
          yield [
            day(p.paidAt),
            member,
            usd(p.amountCents),
            p.method,
            p.note,
            p.tenderedCurrency,
            handed(p.tenderedCurrency, p.tenderedAmount),
          ];
        }
      })(),
    };
  }
  if (kind === "sales") {
    return {
      header: ["Date", "Items", "USD", "Method", ...tender],
      rows: (async function* () {
        for await (const s of saleRows()) {
          yield [
            day(s.soldAt),
            s.items,
            usd(s.totalCents),
            s.method,
            s.tenderedCurrency,
            handed(s.tenderedCurrency, s.tenderedAmount),
          ];
        }
      })(),
    };
  }
  if (kind === "stock") {
    return {
      header: ["Product", "SKU", "Price USD", "Cost USD", "In stock"],
      rows: (async function* () {
        for await (const p of paged((offset) =>
          qAll(
            db
              .select()
              .from(products)
              .where(eq(products.gymId, gymId))
              .orderBy(asc(products.name), asc(products.id))
              .limit(CHUNK)
              .offset(offset),
          ),
        )) {
          yield [
            p.name,
            p.sku,
            usd(p.priceCents),
            p.costCents === null ? null : usd(p.costCents),
            p.quantityOnHand,
          ];
        }
      })(),
    };
  }

  return {
    header: ["Date", "Type", "Description", "USD", "Method", ...tender],
    rows: (async function* () {
      for await (const { p, member } of paymentRows()) {
        yield [day(p.paidAt), "Membership", member, usd(p.amountCents), p.method, p.tenderedCurrency, handed(p.tenderedCurrency, p.tenderedAmount)];
      }
      for await (const s of saleRows()) {
        yield [day(s.soldAt), "Retail", s.items, usd(s.totalCents), s.method, s.tenderedCurrency, handed(s.tenderedCurrency, s.tenderedAmount)];
      }
      const back = await qAll(
        db
          .select()
          .from(refunds)
          .where(
            and(
              eq(refunds.gymId, gymId),
              gte(refunds.refundedAt, start),
              lt(refunds.refundedAt, end),
            ),
          )
          .orderBy(asc(refunds.refundedAt)),
      );
      for (const r of back) {
        yield [day(r.refundedAt), "Refund", r.reason, -usd(r.amountCents), r.method, r.tenderedCurrency, handed(r.tenderedCurrency, r.tenderedAmount)];
      }
      const spent = await qAll(
        db
          .select()
          .from(expenses)
          .where(
            and(
              eq(expenses.gymId, gymId),
              gte(expenses.spentAt, start),
              lt(expenses.spentAt, end),
              sql`${expenses.voidedAt} is null`,
            ),
          )
          .orderBy(asc(expenses.spentAt)),
      );
      for (const e of spent) {
        yield [day(e.spentAt), "Expense", `${e.category}: ${e.description}`, -usd(e.amountCents), e.method, e.tenderedCurrency, handed(e.tenderedCurrency, e.tenderedAmount)];
      }
    })(),
  };
}

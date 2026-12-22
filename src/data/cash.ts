import { and, eq, gte, isNull, lt } from "drizzle-orm";
import type { AppDb } from "@/db";
import {
  cashExchanges,
  expenses,
  members,
  payments,
  refunds,
  sales,
} from "@/db/schema";
import { gymDayRange } from "@/lib/dates";
import { qAll } from "./exec";

export type CashLine = {
  key: string;
  kind: "Sale" | "Payment" | "Refund" | "Expense" | "Exchange";
  at: string;
  label: string;
  /** Signed: what went into the dollar drawer, in cents. */
  usd: number;
  /** Signed: what went into the pound drawer. */
  lbp: number;
  /** Recorded before the app kept what was handed over; counted as dollars. */
  assumed: boolean;
};

type Tendered = {
  method: string;
  amountCents: number;
  tenderedCurrency: "USD" | "LBP" | null;
  tenderedAmount: number | null;
};

function drawer(row: Tendered, sign: 1 | -1) {
  const lbp = row.tenderedCurrency === "LBP";
  const amount = sign * (row.tenderedAmount ?? row.amountCents);
  return {
    usd: lbp ? 0 : amount,
    lbp: lbp ? amount : 0,
    assumed: row.tenderedCurrency === null,
  };
}

/**
 * Everything on one gym day that moved money: cash lines change the drawers,
 * card and transfer are only totalled.
 */
export async function cashDay(
  db: AppDb,
  gymId: number,
  date: string,
  timezone: string,
) {
  const { start, end } = gymDayRange(date, timezone);
  const paid = await qAll(
    db
      .select({ row: payments, member: members.fullName })
      .from(payments)
      .innerJoin(members, eq(payments.memberId, members.id))
      .where(
        and(
          eq(payments.gymId, gymId),
          gte(payments.paidAt, start),
          lt(payments.paidAt, end),
        ),
      ),
  );
  const sold = await qAll(
    db
      .select()
      .from(sales)
      .where(
        and(
          eq(sales.gymId, gymId),
          gte(sales.soldAt, start),
          lt(sales.soldAt, end),
        ),
      ),
  );
  const returned = await qAll(
    db
      .select()
      .from(refunds)
      .where(
        and(
          eq(refunds.gymId, gymId),
          gte(refunds.refundedAt, start),
          lt(refunds.refundedAt, end),
        ),
      ),
  );
  const spent = await qAll(
    db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.gymId, gymId),
          isNull(expenses.voidedAt),
          gte(expenses.spentAt, start),
          lt(expenses.spentAt, end),
        ),
      ),
  );
  const exchanged = await qAll(
    db
      .select()
      .from(cashExchanges)
      .where(
        and(
          eq(cashExchanges.gymId, gymId),
          gte(cashExchanges.exchangedAt, start),
          lt(cashExchanges.exchangedAt, end),
        ),
      ),
  );

  const entries = [
    ...paid.map(({ row, member }) => ({
      key: `p${row.id}`,
      kind: "Payment" as const,
      at: row.paidAt,
      label: member,
      sign: 1 as const,
      row: row as Tendered,
    })),
    ...sold.map((row) => ({
      key: `s${row.id}`,
      kind: "Sale" as const,
      at: row.soldAt,
      label: "Retail sale",
      sign: 1 as const,
      row: { ...row, amountCents: row.totalCents } as Tendered,
    })),
    ...returned.map((row) => ({
      key: `r${row.id}`,
      kind: "Refund" as const,
      at: row.refundedAt,
      label: row.reason,
      sign: -1 as const,
      row: row as Tendered,
    })),
    ...spent.map((row) => ({
      key: `e${row.id}`,
      kind: "Expense" as const,
      at: row.spentAt,
      label: `${row.category}: ${row.description}`,
      sign: -1 as const,
      row: row as Tendered,
    })),
  ];

  const lines: CashLine[] = entries
    .filter((e) => e.row.method === "cash")
    .map((e) => ({
      key: e.key,
      kind: e.kind,
      at: e.at,
      label: e.label,
      ...drawer(e.row, e.sign),
    }));
  for (const x of exchanged) {
    const fromUsd = x.fromCurrency === "USD";
    lines.push({
      key: `x${x.id}`,
      kind: "Exchange",
      at: x.exchangedAt,
      label: "Change given in the other currency",
      usd: fromUsd ? -x.fromAmount : x.toAmount,
      lbp: fromUsd ? x.toAmount : -x.fromAmount,
      assumed: false,
    });
  }
  lines.sort((a, b) => a.at.localeCompare(b.at));

  const other = { card: 0, transfer: 0 };
  for (const e of entries) {
    if (e.row.method === "card" || e.row.method === "transfer") {
      other[e.row.method] += e.sign * e.row.amountCents;
    }
  }

  return {
    lines,
    usd: lines.reduce((sum, l) => sum + l.usd, 0),
    lbp: lines.reduce((sum, l) => sum + l.lbp, 0),
    assumed: lines.filter((l) => l.assumed).length,
    other,
  };
}

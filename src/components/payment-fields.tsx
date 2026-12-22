"use client";

import { useState } from "react";
import { NativeSelect, PaymentMethodSelect } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatMoney,
  normalizeCurrency,
  type DisplayCurrency,
  type MoneySettings,
} from "@/lib/money";
import {
  fullAmount,
  parseTendered,
  tenderedInput,
  tenderedToUsdCents,
} from "@/lib/tender";

/**
 * Amount, currency and method, with what will still be owed. Starts at the
 * full amount; give it a `key` to start again when the amount due changes.
 */
export function PaymentFields({
  id,
  dueCents,
  money,
  kind = "payment",
}: {
  id: string;
  dueCents: number;
  money: MoneySettings;
  /** A refund gives money back, up to what is left of the payment. */
  kind?: "payment" | "refund" | "expense";
}) {
  const rate = money.usdToLbpRate;
  const start = normalizeCurrency(money.currency);
  const full = (to: DisplayCurrency) =>
    dueCents ? tenderedInput(fullAmount(dueCents, to, rate), to) : "";
  const [currency, setCurrency] = useState<DisplayCurrency>(start);
  const [amount, setAmount] = useState(() => full(start));

  const tendered = parseTendered(amount, currency);
  const remaining =
    tendered === null
      ? null
      : dueCents - tenderedToUsdCents(tendered, currency, rate, dueCents);

  return (
    <>
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <div className="space-y-1">
          <Label htmlFor={`${id}-amount`}>
            {kind === "refund" ? "Amount to give back" : "Amount paid"}
          </Label>
          <Input
            id={`${id}-amount`}
            name="amountPaid"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-describedby={`${id}-remaining`}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${id}-currency`}>Currency</Label>
          <NativeSelect
            id={`${id}-currency`}
            name="paidCurrency"
            value={currency}
            onChange={(e) => {
              const next = normalizeCurrency(e.target.value);
              setCurrency(next);
              setAmount(full(next));
            }}
          >
            <option value="USD">USD</option>
            <option value="LBP">LBP</option>
          </NativeSelect>
        </div>
      </div>
      <p
        id={`${id}-remaining`}
        className={kind === "expense" ? "sr-only" : "text-sm tabular-nums"}
      >
        {remaining === null
          ? "Enter a number"
          : kind === "expense"
            ? ""
            : kind === "refund"
              ? remaining >= 0
                ? `Left to refund after this: ${formatMoney(remaining, money)}`
                : "That is more than was paid"
              : remaining > 0
            ? `Still owed after this: ${formatMoney(remaining, money)}`
            : remaining < 0
              ? `Credit after this: ${formatMoney(-remaining, money)}`
              : "Paid in full"}
      </p>
      <div className="space-y-1">
        <Label htmlFor={`${id}-method`}>Payment method</Label>
        <PaymentMethodSelect id={`${id}-method`} />
      </div>
    </>
  );
}

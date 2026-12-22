"use client";

import { useState } from "react";
import { faRightLeft } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import { NativeSelect } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exchangeCashAction } from "@/lib/actions";
import { formatLbp, formatUsd } from "@/lib/closing";
import { fullAmount, parseTendered } from "@/lib/tender";

export function ExchangeDialog({ rate }: { rate: number }) {
  const [from, setFrom] = useState<"USD" | "LBP">("LBP");
  const [amount, setAmount] = useState("");
  const value = parseTendered(amount, from);
  const into =
    value === null
      ? null
      : from === "USD"
        ? formatLbp(fullAmount(value, "LBP", rate))
        : formatUsd(Math.round((value * 100) / rate));
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={faRightLeft} />
          Currency exchange
        </>
      }
      triggerProps={{ variant: "secondary" }}
      title="Change given in the other currency"
      submit="Record exchange"
      action={exchangeCashAction}
      success="Exchange recorded"
    >
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <div className="space-y-1">
          <Label htmlFor="amount">Taken out of the drawer</Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="fromCurrency">Currency</Label>
          <NativeSelect
            id="fromCurrency"
            name="fromCurrency"
            value={from}
            onChange={(e) => setFrom(e.target.value as "USD" | "LBP")}
          >
            <option value="LBP">LBP</option>
            <option value="USD">USD</option>
          </NativeSelect>
        </div>
      </div>
      <p className="text-sm tabular-nums">
        {into ? `Counts as ${into} kept in the other drawer` : "Enter a number"}
      </p>
    </FormDialog>
  );
}

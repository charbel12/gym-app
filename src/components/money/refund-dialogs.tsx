"use client";

import { useState } from "react";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import { PaymentMethodSelect, NativeSelect } from "@/components/form-fields";
import { PaymentFields } from "@/components/payment-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { refundPaymentAction, refundSaleAction } from "@/lib/actions";
import { formatMoney, normalizeCurrency, type MoneySettings } from "@/lib/money";

function Reason({ id }: { id: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>Reason</Label>
      <Input id={id} name="reason" required maxLength={200} />
    </div>
  );
}

function Check({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex min-h-8 items-center gap-2 max-sm:min-h-11">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="size-4 accent-ink"
      />
      {label}
    </label>
  );
}

const trigger = (
  <>
    <FaIcon icon={faRotateLeft} />
    Refund
  </>
);

export function RefundSaleDialog({
  saleId,
  method,
  items,
  money,
}: {
  saleId: number;
  method: string;
  items: { saleItemId: number; name: string; left: number; unitCents: number }[];
  money: MoneySettings;
}) {
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const total = items.reduce(
    (sum, i) => sum + i.unitCents * (quantities[i.saleItemId] ?? 0),
    0,
  );
  return (
    <FormDialog
      trigger={trigger}
      triggerProps={{ variant: "secondary", size: "sm" }}
      title="Refund a sale"
      submit={`Give back ${formatMoney(total, money)}`}
      submitDisabled={!total}
      action={refundSaleAction}
      success="Refund recorded"
    >
      <input type="hidden" name="saleId" value={saleId} />
      <input
        type="hidden"
        name="itemIds"
        value={items.map((i) => i.saleItemId).join(",")}
      />
      {items.map((item) => (
        <fieldset
          key={item.saleItemId}
          className="rounded-lg border border-line p-2"
        >
          <legend className="px-1 font-medium">{item.name}</legend>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor={`q-${item.saleItemId}`}>
              Quantity (of {item.left})
            </Label>
            <Input
              id={`q-${item.saleItemId}`}
              name={`quantity-${item.saleItemId}`}
              type="number"
              min={0}
              max={item.left}
              className="w-20"
              value={quantities[item.saleItemId] ?? 0}
              onChange={(e) =>
                setQuantities((q) => ({
                  ...q,
                  [item.saleItemId]: Math.max(
                    0,
                    Math.min(item.left, Math.floor(Number(e.target.value))),
                  ),
                }))
              }
            />
            <Check
              name={`restock-${item.saleItemId}`}
              label="Back in stock"
              defaultChecked
            />
          </div>
        </fieldset>
      ))}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`method-${saleId}`}>Given back by</Label>
          <PaymentMethodSelect
            id={`method-${saleId}`}
            defaultValue={method}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`currency-${saleId}`}>Currency</Label>
          <NativeSelect
            id={`currency-${saleId}`}
            name="paidCurrency"
            defaultValue={normalizeCurrency(money.currency)}
          >
            <option value="USD">USD</option>
            <option value="LBP">LBP</option>
          </NativeSelect>
        </div>
      </div>
      <Reason id={`reason-${saleId}`} />
    </FormDialog>
  );
}

export function RefundPaymentDialog({
  paymentId,
  refundableCents,
  hasSubscription,
  money,
}: {
  paymentId: number;
  refundableCents: number;
  hasSubscription: boolean;
  money: MoneySettings;
}) {
  return (
    <FormDialog
      trigger={trigger}
      triggerProps={{ variant: "secondary", size: "sm" }}
      title="Refund a payment"
      submit="Record refund"
      action={refundPaymentAction}
      success="Refund recorded"
    >
      <input type="hidden" name="paymentId" value={paymentId} />
      <PaymentFields
        key={refundableCents}
        id={`refund-${paymentId}`}
        dueCents={refundableCents}
        money={money}
        kind="refund"
      />
      <Reason id={`reason-${paymentId}`} />
      <div>
        <Check name="cancelCharge" label="Also cancel this charge" />
        {hasSubscription ? (
          <Check name="cancelSubscription" label="Cancel subscription" />
        ) : null}
      </div>
    </FormDialog>
  );
}

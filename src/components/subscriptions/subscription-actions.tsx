"use client";

import { useState } from "react";
import {
  faCheck,
  faIdCard,
  faMoneyBill,
  faPlay,
  faRotate,
  faSnowflake,
} from "@fortawesome/free-solid-svg-icons";
import {
  assignSubscriptionAction,
  freezeSubscriptionAction,
  recordPaymentAction,
  renewSubscriptionAction,
} from "@/lib/actions";
import { formatMoney, type MoneySettings } from "@/lib/money";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import {
  FormError,
  NativeSelect,
} from "@/components/form-fields";
import { PaymentFields } from "@/components/payment-fields";
import { StartDateFields } from "@/components/start-date-fields";
import { Spinner } from "@/components/spinner";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Renewing takes money, so it shows what will happen before doing it. */
export function RenewDialog({
  subscriptionId,
  memberName,
  planName,
  priceCents,
  money,
  newEndDate,
  small,
  defaultOpen,
  onClose,
}: {
  subscriptionId: number;
  memberName: string;
  planName: string;
  priceCents: number;
  money: MoneySettings;
  newEndDate: string;
  small?: boolean;
  /** Opened by the caller, which shows its own button. */
  defaultOpen?: boolean;
  onClose?: () => void;
}) {
  return (
    <FormDialog
      defaultOpen={defaultOpen}
      hideTrigger={defaultOpen}
      onClose={onClose}
      trigger={
        <>
          <FaIcon icon={faRotate} />
          Renew
        </>
      }
      triggerProps={{
        size: small ? "sm" : "default",
        variant: small ? "secondary" : "default",
        "aria-label": `Renew ${planName} for ${memberName}`,
      }}
      title={`Renew for ${memberName}`}
      submit="Renew"
      submitIcon={faCheck}
      action={renewSubscriptionAction}
      success={`${memberName} renewed until ${newEndDate}`}
    >
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-subtle">Plan</dt>
        <dd className="text-end">{planName}</dd>
        <dt className="text-subtle">Price</dt>
        <dd className="text-end font-semibold tabular-nums">
          {formatMoney(priceCents, money)}
        </dd>
        <dt className="text-subtle">New end date</dt>
        <dd className="text-end font-semibold tabular-nums">{newEndDate}</dd>
      </dl>
      <PaymentFields
        id={`renew-${subscriptionId}`}
        dueCents={priceCents}
        money={money}
      />
    </FormDialog>
  );
}

export function FreezeButton({
  subscriptionId,
  frozen,
}: {
  subscriptionId: number;
  frozen: boolean;
}) {
  const { error, pending, onSubmit } = useAction(freezeSubscriptionAction, {
    success: frozen ? "Subscription resumed" : "Subscription frozen",
  });
  return (
    <form onSubmit={onSubmit} className="contents">
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      <input type="hidden" name="freeze" value={frozen ? "false" : "true"} />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {pending ? (
          <Spinner />
        ) : (
          <FaIcon icon={frozen ? faPlay : faSnowflake} />
        )}
        {pending ? "Updating…" : frozen ? "Unfreeze" : "Freeze"}
      </Button>
      <FormError>{error}</FormError>
    </form>
  );
}

export function AssignPlanDialog({
  memberId,
  plans,
  money,
  hasValidPlan,
  primary,
  today,
}: {
  memberId: number;
  plans: { id: number; label: string; priceCents: number }[];
  money: MoneySettings;
  hasValidPlan: boolean;
  primary?: boolean;
  today: string;
}) {
  const [planId, setPlanId] = useState(plans[0]?.id);
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={faIdCard} />
          Assign plan
        </>
      }
      triggerProps={{ variant: primary ? "default" : "secondary" }}
      title="Assign plan"
      submit="Assign plan"
      submitIcon={faCheck}
      submitDisabled={plans.length === 0}
      action={assignSubscriptionAction}
      success="Plan assigned"
    >
      <input type="hidden" name="memberId" value={memberId} />
      {hasValidPlan ? (
        <p className="rounded-lg bg-warning-tint p-2 text-warning">
          This member already has a plan that is still valid. Assigning another
          one charges them again.
        </p>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor="planId">Plan</Label>
        <NativeSelect
          id="planId"
          name="planId"
          required
          value={plan?.id ?? ""}
          onChange={(e) => setPlanId(Number(e.target.value))}
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <StartDateFields today={today} />
      {plan ? (
        <PaymentFields
          key={plan.id}
          id="assign"
          dueCents={plan.priceCents}
          money={money}
        />
      ) : null}
    </FormDialog>
  );
}

/** Money against an outstanding balance. */
export function RecordPaymentDialog({
  memberId,
  memberName,
  balanceCents,
  money,
}: {
  memberId: number;
  memberName: string;
  balanceCents: number;
  money: MoneySettings;
}) {
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={faMoneyBill} />
          Record payment
        </>
      }
      triggerProps={{ variant: "secondary" }}
      title={`Payment from ${memberName}`}
      submit="Record payment"
      submitIcon={faCheck}
      action={recordPaymentAction}
      success="Payment recorded"
    >
      <input type="hidden" name="memberId" value={memberId} />
      <PaymentFields
        key={balanceCents}
        id="record"
        dueCents={Math.max(0, balanceCents)}
        money={money}
      />
      <div className="space-y-1">
        <Label htmlFor="note">Note</Label>
        <Input id="note" name="note" />
      </div>
    </FormDialog>
  );
}

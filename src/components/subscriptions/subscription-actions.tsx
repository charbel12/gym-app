"use client";

import {
  faCheck,
  faIdCard,
  faPlay,
  faRotate,
  faSnowflake,
} from "@fortawesome/free-solid-svg-icons";
import {
  assignSubscriptionAction,
  freezeSubscriptionAction,
  renewSubscriptionAction,
} from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import {
  FormError,
  NativeSelect,
  PaymentMethodSelect,
} from "@/components/form-fields";
import { Spinner } from "@/components/spinner";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

/** Renewing takes money, so it shows what will happen before doing it. */
export function RenewDialog({
  subscriptionId,
  memberName,
  planName,
  price,
  newEndDate,
  small,
}: {
  subscriptionId: number;
  memberName: string;
  planName: string;
  price: string;
  newEndDate: string;
  small?: boolean;
}) {
  return (
    <FormDialog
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
      submit={`Take ${price} and renew`}
      submitIcon={faCheck}
      action={renewSubscriptionAction}
      success={`${memberName} renewed until ${newEndDate}`}
    >
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-subtle">Plan</dt>
        <dd className="text-end">{planName}</dd>
        <dt className="text-subtle">Price</dt>
        <dd className="text-end font-semibold tabular-nums">{price}</dd>
        <dt className="text-subtle">New end date</dt>
        <dd className="text-end font-semibold tabular-nums">{newEndDate}</dd>
      </dl>
      <div className="space-y-1">
        <Label htmlFor={`method-${subscriptionId}`}>Payment method</Label>
        <PaymentMethodSelect id={`method-${subscriptionId}`} />
      </div>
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
  hasValidPlan,
  primary,
}: {
  memberId: number;
  plans: { id: number; label: string }[];
  hasValidPlan: boolean;
  primary?: boolean;
}) {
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
      submit="Assign & record payment"
      submitIcon={faCheck}
      submitDisabled={plans.length === 0}
      action={assignSubscriptionAction}
      success="Plan assigned and payment recorded"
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
        <NativeSelect id="planId" name="planId" required>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="method">Payment method</Label>
        <PaymentMethodSelect id="method" />
      </div>
    </FormDialog>
  );
}

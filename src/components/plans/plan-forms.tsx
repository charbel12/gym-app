"use client";

import {
  faBan,
  faCheck,
  faFloppyDisk,
  faPen,
  faPlus,
} from "@fortawesome/free-solid-svg-icons";
import {
  createPlanAction,
  togglePlanAction,
  updatePlanAction,
} from "@/lib/actions";
import { usdCentsToDisplay } from "@/lib/money";
import { FaIcon } from "@/components/fa-icon";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Plan = {
  id: number;
  name: string;
  description: string | null;
  durationDays: number;
  priceCents: number;
  classCredits: number | null;
  active: boolean;
};

function PlanFields({
  plan,
  currency,
  usdToLbpRate,
}: {
  plan?: Plan;
  currency: string;
  usdToLbpRate: number;
}) {
  const defaultPrice = plan
    ? usdCentsToDisplay(plan.priceCents, currency, usdToLbpRate)
    : 79;

  return (
    <>
      <div className="space-y-1">
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          name="name"
          required
          defaultValue={plan?.name}
                  />
      </div>
      <div className="space-y-1">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          name="description"
          rows={2}
          defaultValue={plan?.description ?? ""}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="durationDays">Duration (days)</Label>
          <Input
            id="durationDays"
            name="durationDays"
            type="number"
            min={1}
            required
            defaultValue={plan?.durationDays ?? 30}
                      />
        </div>
        <div className="space-y-1">
          <Label htmlFor="price">Price ({currency})</Label>
          <Input
            id="price"
            name="price"
            type="number"
            min={0}
            step="0.01"
            required
            defaultValue={defaultPrice}
                      />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="classCredits">Class credits (optional)</Label>
        <Input
          id="classCredits"
          name="classCredits"
          type="number"
          min={0}
          defaultValue={plan?.classCredits ?? ""}
                  />
      </div>
      {plan ? (
        <p className="text-xs text-subtle">
          Price changes apply to new sales and renewals. Existing subscriptions
          keep their current end date until renewed.
        </p>
      ) : null}
    </>
  );
}

export function PlanForms({
  plan,
  currency = "USD",
  usdToLbpRate = 89500,
}: {
  plan?: Plan;
  currency?: string;
  usdToLbpRate?: number;
}) {
  if (!plan) {
    return (
      <FormDialog
        trigger={
          <>
            <FaIcon icon={faPlus} />
            Add plan
          </>
        }
        title="New membership plan"
        submit="Create plan"
        submitIcon={faPlus}
        action={createPlanAction}
        success="Plan created"
      >
        <PlanFields currency={currency} usdToLbpRate={usdToLbpRate} />
      </FormDialog>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <FormDialog
        trigger={
          <>
            <FaIcon icon={faPen} />
            Edit
          </>
        }
        triggerProps={{
          size: "sm",
          variant: "secondary",
          "aria-label": `Edit ${plan.name}`,
        }}
        title="Edit plan"
        submit="Save changes"
        submitIcon={faFloppyDisk}
        action={updatePlanAction}
        success="Plan saved"
      >
        <input type="hidden" name="id" value={plan.id} />
        <PlanFields
          plan={plan}
          currency={currency}
          usdToLbpRate={usdToLbpRate}
        />
      </FormDialog>
      <ConfirmDialog
        trigger={
          <>
            <FaIcon icon={plan.active ? faBan : faCheck} />
            {plan.active ? "Deactivate" : "Activate"}
          </>
        }
        label={`${plan.active ? "Deactivate" : "Activate"} ${plan.name}`}
        title={`${plan.active ? "Deactivate" : "Activate"} ${plan.name}?`}
        confirm={plan.active ? "Deactivate" : "Activate"}
        action={togglePlanAction}
        fields={{ id: String(plan.id), active: String(plan.active) }}
        success={plan.active ? "Plan deactivated" : "Plan activated"}
      >
        {plan.active
          ? "It can no longer be chosen for new members. Current subscriptions are not affected."
          : "It can be chosen for new members again."}
      </ConfirmDialog>
    </div>
  );
}

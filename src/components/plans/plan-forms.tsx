"use client";

import { useState, useTransition } from "react";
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
import { Spinner } from "@/components/spinner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
      <div className="space-y-1.5">
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          name="name"
          required
          defaultValue={plan?.name}
          className="h-10"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          name="description"
          rows={2}
          defaultValue={plan?.description ?? ""}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="durationDays">Duration (days)</Label>
          <Input
            id="durationDays"
            name="durationDays"
            type="number"
            min={1}
            required
            defaultValue={plan?.durationDays ?? 30}
            className="h-10"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="price">Price ({currency})</Label>
          <Input
            id="price"
            name="price"
            type="number"
            min={0}
            step="0.01"
            required
            defaultValue={defaultPrice}
            className="h-10"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="classCredits">Class credits (optional)</Label>
        <Input
          id="classCredits"
          name="classCredits"
          type="number"
          min={0}
          defaultValue={plan?.classCredits ?? ""}
          className="h-10"
        />
      </div>
      {plan ? (
        <p className="text-[11px] text-[var(--sc-subtle)]">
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
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (plan) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger
            render={
              <Button size="sm" variant="secondary" className="border" />
            }
          >
            <FaIcon icon={faPen} />
            Edit
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit plan</DialogTitle>
            </DialogHeader>
            <form
              className="space-y-3"
              action={(fd) => {
                setError(null);
                startTransition(async () => {
                  const result = await updatePlanAction(fd);
                  if (result && "error" in result && result.error) {
                    setError(result.error);
                    return;
                  }
                  setOpen(false);
                });
              }}
            >
              <input type="hidden" name="id" value={plan.id} />
              <PlanFields
                plan={plan}
                currency={currency}
                usdToLbpRate={usdToLbpRate}
              />
              {error ? <p className="text-sm text-red-600">{error}</p> : null}
              <Button
                type="submit"
                disabled={pending}
                className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
              >
                {pending ? <Spinner /> : <FaIcon icon={faFloppyDisk} />}
                {pending ? "Saving…" : "Save changes"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
        <form
          action={(fd) => {
            startTransition(async () => {
              await togglePlanAction(fd);
            });
          }}
        >
          <input type="hidden" name="id" value={plan.id} />
          <input type="hidden" name="active" value={String(plan.active)} />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            className="border"
            disabled={pending}
          >
            {pending ? (
              <Spinner />
            ) : (
              <FaIcon icon={plan.active ? faBan : faCheck} />
            )}
            {pending
              ? "Updating…"
              : plan.active
                ? "Deactivate"
                : "Activate"}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button className="bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]" />
        }
      >
        <FaIcon icon={faPlus} />
        Add plan
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New membership plan</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          action={(fd) => {
            setError(null);
            startTransition(async () => {
              const result = await createPlanAction(fd);
              if (result && "error" in result && result.error) {
                setError(result.error);
                return;
              }
              setOpen(false);
            });
          }}
        >
          <PlanFields currency={currency} usdToLbpRate={usdToLbpRate} />
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button
            type="submit"
            disabled={pending}
            className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            {pending ? <Spinner /> : <FaIcon icon={faPlus} />}
            {pending ? "Saving…" : "Create plan"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

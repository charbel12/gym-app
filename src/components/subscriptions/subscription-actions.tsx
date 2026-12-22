"use client";

import { useState, useTransition } from "react";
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
import { Spinner } from "@/components/spinner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

type Plan = {
  id: number;
  name: string;
  priceCents: number;
  durationDays: number;
};

export function SubscriptionActions({
  mode,
  memberId,
  plans,
  subscriptionId,
  frozen,
  expired,
  hasValidPlan,
}: {
  mode: "assign" | "manage";
  memberId?: number;
  plans?: Plan[];
  subscriptionId?: number;
  frozen?: boolean;
  /** Renewing is still offered; freezing an ended subscription is not. */
  expired?: boolean;
  hasValidPlan?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (mode === "manage" && subscriptionId) {
    const failed = (result: unknown) => {
      const problem = (result as { error?: string } | undefined)?.error;
      setError(problem ?? null);
    };
    return (
      <div className="flex flex-wrap gap-2">
        <form
          action={(fd) => {
            startTransition(async () => {
              failed(await renewSubscriptionAction(fd));
            });
          }}
        >
          <input type="hidden" name="subscriptionId" value={subscriptionId} />
          <input type="hidden" name="method" value="cash" />
          <Button
            type="submit"
            size="sm"
            disabled={pending}
            className="bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            {pending ? <Spinner /> : <FaIcon icon={faRotate} />}
            {pending ? "Renewing…" : "Renew"}
          </Button>
        </form>
        {expired ? null : (
        <form
          action={(fd) => {
            startTransition(async () => {
              failed(await freezeSubscriptionAction(fd));
            });
          }}
        >
          <input type="hidden" name="subscriptionId" value={subscriptionId} />
          <input type="hidden" name="freeze" value={frozen ? "false" : "true"} />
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
              <FaIcon icon={frozen ? faPlay : faSnowflake} />
            )}
            {pending ? "Updating…" : frozen ? "Unfreeze" : "Freeze"}
          </Button>
        </form>
        )}
        {error ? (
          <p role="alert" className="w-full text-sm text-red-600">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size="sm"
            className="bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          />
        }
      >
        <FaIcon icon={faIdCard} />
        Assign plan
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign plan</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          action={(fd) => {
            setError(null);
            startTransition(async () => {
              const result = await assignSubscriptionAction(fd);
              if (result && "error" in result && result.error) {
                setError(result.error);
                return;
              }
              setOpen(false);
            });
          }}
        >
          <input type="hidden" name="memberId" value={memberId} />
          {hasValidPlan ? (
            <p className="rounded-lg bg-[#fff3bf] p-2 text-sm">
              This member already has a plan that is still valid. Assigning
              another one charges them again.
            </p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="planId">Plan</Label>
            <select
              id="planId"
              name="planId"
              required
              className="h-10 w-full rounded-lg border border-[var(--sc-border)] bg-white px-3 text-sm"
            >
              {plans?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.durationDays}d
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="method">Payment method</Label>
            <select
              id="method"
              name="method"
              className="h-10 w-full rounded-lg border border-[var(--sc-border)] bg-white px-3 text-sm"
              defaultValue="cash"
            >
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="transfer">Transfer</option>
            </select>
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button
            type="submit"
            disabled={pending}
            className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            {pending ? <Spinner /> : <FaIcon icon={faCheck} />}
            {pending ? "Saving…" : "Assign & record payment"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

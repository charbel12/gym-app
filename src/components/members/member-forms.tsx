"use client";

import { useState, useTransition } from "react";
import {
  faFloppyDisk,
  faPen,
  faPlus,
  faUserPlus,
} from "@fortawesome/free-solid-svg-icons";
import { createMemberAction, updateMemberAction } from "@/lib/actions";
import { formatMoney } from "@/lib/money";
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

type Member = {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: string;
};

type PlanOption = {
  id: number;
  name: string;
  durationDays: number;
  priceCents: number;
};

export function MemberForms({
  mode,
  member,
  plans = [],
  currency = "USD",
  usdToLbpRate = 89500,
}: {
  mode: "create" | "edit";
  member?: Member;
  plans?: PlanOption[];
  currency?: string;
  usdToLbpRate?: number;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const money = { currency, usdToLbpRate };

  function onSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result =
        mode === "create"
          ? await createMemberAction(formData)
          : await updateMemberAction(formData);
      if (result && "error" in result && result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            className={
              mode === "create"
                ? "bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
                : "w-full border bg-white"
            }
            variant={mode === "create" ? "default" : "secondary"}
          />
        }
      >
        <FaIcon icon={mode === "create" ? faPlus : faPen} />
        {mode === "create" ? "Add member" : "Edit member"}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Add member" : "Edit member"}
          </DialogTitle>
        </DialogHeader>
        <form action={onSubmit} className="space-y-3">
          {member ? <input type="hidden" name="id" value={member.id} /> : null}
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              name="fullName"
              required
              defaultValue={member?.fullName}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              defaultValue={member?.email ?? ""}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone (WhatsApp)</Label>
            <Input
              id="phone"
              name="phone"
              defaultValue={member?.phone ?? ""}
              className="h-10"
              placeholder="+961…"
            />
          </div>
          {mode === "create" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="planId">Plan</Label>
                <select
                  id="planId"
                  name="planId"
                  required
                  className="h-10 w-full rounded-lg border border-[var(--sc-border)] bg-white px-3 text-sm"
                  defaultValue={plans[0]?.id ?? ""}
                >
                  {plans.length === 0 ? (
                    <option value="">No active plans — create one first</option>
                  ) : (
                    plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.durationDays}d ·{" "}
                        {formatMoney(p.priceCents, money)}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="method">Payment method</Label>
                <select
                  id="method"
                  name="method"
                  defaultValue="cash"
                  className="h-10 w-full rounded-lg border border-[var(--sc-border)] bg-white px-3 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="transfer">Transfer</option>
                </select>
                <p className="text-[11px] text-[var(--sc-subtle)]">
                  Creates the member, starts the subscription, and records the
                  first payment.
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <select
                id="status"
                name="status"
                defaultValue={member?.status}
                className="h-10 w-full rounded-lg border border-[var(--sc-border)] bg-white px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="expired">Expired</option>
              </select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              name="notes"
              defaultValue={member?.notes ?? ""}
              rows={3}
            />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button
            type="submit"
            disabled={pending || (mode === "create" && plans.length === 0)}
            className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            {pending ? (
              <Spinner />
            ) : (
              <FaIcon icon={mode === "create" ? faUserPlus : faFloppyDisk} />
            )}
            {pending
              ? "Saving…"
              : mode === "create"
                ? "Create & start plan"
                : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

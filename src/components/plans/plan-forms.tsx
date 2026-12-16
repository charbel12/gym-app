"use client";

import { useState, useTransition } from "react";
import { createPlanAction, togglePlanAction } from "@/lib/actions";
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

export function PlanForms({
  plan,
}: {
  plan?: {
    id: number;
    active: boolean;
  };
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (plan) {
    return (
      <form
        action={(fd) => {
          startTransition(async () => {
            await togglePlanAction(fd);
          });
        }}
      >
        <input type="hidden" name="id" value={plan.id} />
        <input type="hidden" name="active" value={String(plan.active)} />
        <Button type="submit" size="sm" variant="secondary" className="border" disabled={pending}>
          {plan.active ? "Deactivate" : "Activate"}
        </Button>
      </form>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button className="bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]" />
        }
      >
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
          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" name="description" rows={2} />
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
                defaultValue={30}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="price">Price (current currency)</Label>
              <Input
                id="price"
                name="price"
                type="number"
                min={0}
                step="0.01"
                required
                defaultValue={79}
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
              className="h-10"
            />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button
            type="submit"
            disabled={pending}
            className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            {pending ? "Saving…" : "Create plan"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

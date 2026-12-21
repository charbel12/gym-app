"use client";

import { useState, useTransition } from "react";
import {
  faCheck,
  faPlus,
  faSliders,
} from "@fortawesome/free-solid-svg-icons";
import { adjustStockAction, createProductAction } from "@/lib/actions";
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

export function InventoryForms({
  mode,
  product,
}: {
  mode: "create" | "adjust";
  product?: { id: number; name: string; quantityOnHand: number };
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            size={mode === "adjust" ? "sm" : "default"}
            variant={mode === "adjust" ? "secondary" : "default"}
            className={
              mode === "create"
                ? "bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
                : "border"
            }
          />
        }
      >
        <FaIcon icon={mode === "create" ? faPlus : faSliders} />
        {mode === "create" ? "Add product" : "Adjust stock"}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Add product" : `Adjust · ${product?.name}`}
          </DialogTitle>
        </DialogHeader>
        {mode === "create" ? (
          <form
            className="space-y-3"
            action={(fd) => {
              setError(null);
              startTransition(async () => {
                const result = await createProductAction(fd);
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
              <Label htmlFor="sku">SKU</Label>
              <Input id="sku" name="sku" required className="h-10" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="price">Price (current)</Label>
                <Input
                  id="price"
                  name="price"
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quantity">Qty</Label>
                <Input
                  id="quantity"
                  name="quantity"
                  type="number"
                  min={0}
                  defaultValue={0}
                  className="h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lowStockThreshold">Low at</Label>
                <Input
                  id="lowStockThreshold"
                  name="lowStockThreshold"
                  type="number"
                  min={0}
                  defaultValue={5}
                  className="h-10"
                />
              </div>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <Button
              type="submit"
              disabled={pending}
              className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
            >
              {pending ? <Spinner /> : <FaIcon icon={faPlus} />}
              {pending ? "Saving…" : "Create"}
            </Button>
          </form>
        ) : (
          <form
            className="space-y-3"
            action={(fd) => {
              setError(null);
              startTransition(async () => {
                const result = await adjustStockAction(fd);
                if (result && "error" in result && result.error) {
                  setError(result.error);
                  return;
                }
                setOpen(false);
              });
            }}
          >
            <input type="hidden" name="productId" value={product?.id} />
            <p className="text-sm text-[var(--sc-subtle)]">
              On hand: {product?.quantityOnHand}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="delta">Change (+ receive / − sell or waste)</Label>
              <Input
                id="delta"
                name="delta"
                type="number"
                required
                className="h-10"
                placeholder="e.g. 10 or -2"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reason">Reason</Label>
              <Input
                id="reason"
                name="reason"
                defaultValue="Adjustment"
                className="h-10"
              />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <Button
              type="submit"
              disabled={pending}
              className="w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
            >
              {pending ? <Spinner /> : <FaIcon icon={faCheck} />}
              {pending ? "Saving…" : "Apply"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

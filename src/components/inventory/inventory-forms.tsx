"use client";

import {
  faCheck,
  faMinus,
  faPlus,
} from "@fortawesome/free-solid-svg-icons";
import {
  adjustStockAction,
  createProductAction,
  setProductCostAction,
} from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AddProductDialog({
  currency,
  defaultOpen,
}: {
  currency: string;
  defaultOpen?: boolean;
}) {
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={faPlus} />
          Add product
        </>
      }
      title="Add product"
      submit="Create"
      submitIcon={faPlus}
      action={createProductAction}
      success="Product added"
      defaultOpen={defaultOpen}
    >
      <div className="space-y-1">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="sku">SKU</Label>
        <Input id="sku" name="sku" required />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor="price">Price ({currency})</Label>
          <Input
            id="price"
            name="price"
            type="number"
            step="0.01"
            min={0}
            required
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="new-cost">Cost ({currency}), optional</Label>
          <Input id="new-cost" name="cost" type="number" step="any" min={0} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="quantity">Quantity</Label>
          <Input
            id="quantity"
            name="quantity"
            type="number"
            min={0}
            defaultValue={0}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="lowStockThreshold">Low at</Label>
          <Input
            id="lowStockThreshold"
            name="lowStockThreshold"
            type="number"
            min={0}
            defaultValue={5}
          />
        </div>
      </div>
    </FormDialog>
  );
}

/** Quick − or + on a product, always with a reason. */
export function AdjustStockDialog({
  product,
  direction,
}: {
  product: { id: number; name: string; quantityOnHand: number };
  direction: 1 | -1;
}) {
  const add = direction === 1;
  return (
    <FormDialog
      trigger={<FaIcon icon={add ? faPlus : faMinus} />}
      triggerProps={{
        variant: "secondary",
        size: "icon-sm",
        "aria-label": `${add ? "Receive" : "Remove"} stock: ${product.name}`,
      }}
      title={`${add ? "Receive" : "Remove"} · ${product.name}`}
      submit="Apply"
      submitIcon={faCheck}
      action={adjustStockAction}
      success={`${product.name}: stock updated`}
    >
      <input type="hidden" name="productId" value={product.id} />
      <p className="text-subtle">On hand: {product.quantityOnHand}</p>
      <div className="space-y-1">
        <Label htmlFor="delta">Change (+ receive, − remove)</Label>
        <Input
          id="delta"
          name="delta"
          type="number"
          required
          defaultValue={direction}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="reason">Reason</Label>
        <Input
          id="reason"
          name="reason"
          required
          defaultValue={add ? "Delivery" : "Damaged or lost"}
        />
      </div>
    </FormDialog>
  );
}

/** What a unit costs the gym, for working out profit. Blank means unknown. */
export function CostDialog({
  productId,
  name,
  cost,
}: {
  productId: number;
  name: string;
  /** In the display currency. */
  cost: number | null;
}) {
  return (
    <FormDialog
      trigger={cost === null ? "Set cost" : "Cost"}
      triggerProps={{
        variant: "ghost",
        size: "sm",
        "aria-label": `Set the cost of ${name}`,
      }}
      title={`Cost of ${name}`}
      submit="Save cost"
      action={setProductCostAction}
      success="Cost saved"
    >
      <input type="hidden" name="productId" value={productId} />
      <div className="space-y-1">
        <Label htmlFor="cost">Cost of one, in the current currency</Label>
        <Input
          id="cost"
          name="cost"
          type="number"
          min="0"
          step="any"
          defaultValue={cost ?? ""}
        />
      </div>
    </FormDialog>
  );
}

"use client";

import {
  faCheck,
  faMinus,
  faPlus,
} from "@fortawesome/free-solid-svg-icons";
import {
  adjustStockAction,
  createProductAction,
  editProductAction,
} from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import { NativeSelect, PaymentMethodSelect } from "@/components/form-fields";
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
  currency,
}: {
  product: { id: number; name: string; quantityOnHand: number };
  direction: 1 | -1;
  currency: string;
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
      {add ? (
        <>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <div className="space-y-1">
              <Label htmlFor="amountPaid">Total cost paid, optional</Label>
              <Input id="amountPaid" name="amountPaid" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="paidCurrency">Currency</Label>
              <NativeSelect
                id="paidCurrency"
                name="paidCurrency"
                defaultValue={currency === "LBP" ? "LBP" : "USD"}
              >
                <option value="USD">USD</option>
                <option value="LBP">LBP</option>
              </NativeSelect>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="method">Paid by</Label>
            <PaymentMethodSelect id="method" />
          </div>
          <p className="text-xs text-subtle">
            A cost is recorded as a stock expense. Cash comes out of today’s
            drawer.
          </p>
        </>
      ) : null}
    </FormDialog>
  );
}

/** Everything about a product except its stock, such as a new price. */
export function EditProductDialog({
  currency,
  product,
}: {
  currency: string;
  product: {
    id: number;
    name: string;
    sku: string;
    lowStockThreshold: number;
    /** In the display currency. */
    price: number;
    cost: number | null;
  };
}) {
  return (
    <FormDialog
      trigger="Edit"
      triggerProps={{
        variant: "ghost",
        size: "sm",
        "aria-label": `Edit ${product.name}`,
      }}
      title={`Edit ${product.name}`}
      submit="Save"
      submitIcon={faCheck}
      action={editProductAction}
      success="Product saved"
    >
      <input type="hidden" name="productId" value={product.id} />
      <div className="space-y-1">
        <Label htmlFor="edit-name">Name</Label>
        <Input id="edit-name" name="name" required defaultValue={product.name} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="edit-sku">SKU</Label>
        <Input id="edit-sku" name="sku" required defaultValue={product.sku} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor="edit-price">Price ({currency})</Label>
          <Input
            id="edit-price"
            name="price"
            type="number"
            step="any"
            min={0}
            required
            defaultValue={product.price}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="edit-cost">Cost of one</Label>
          <Input
            id="edit-cost"
            name="cost"
            type="number"
            step="any"
            min={0}
            defaultValue={product.cost ?? ""}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="edit-low">Low at</Label>
          <Input
            id="edit-low"
            name="lowStockThreshold"
            type="number"
            min={0}
            defaultValue={product.lowStockThreshold}
          />
        </div>
      </div>
      <p className="text-xs text-subtle">
        A new price applies from the next sale. Past sales keep theirs.
      </p>
    </FormDialog>
  );
}

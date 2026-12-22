"use client";

import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import { NativeSelect } from "@/components/form-fields";
import { PaymentFields } from "@/components/payment-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addExpenseAction } from "@/lib/actions";
import { EXPENSE_CATEGORIES } from "@/lib/categories";
import type { MoneySettings } from "@/lib/money";

export function AddExpenseDialog({ money }: { money: MoneySettings }) {
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={faPlus} />
          Add expense
        </>
      }
      title="Add expense"
      submit="Save expense"
      action={addExpenseAction}
      success="Expense saved"
    >
      <div className="space-y-1">
        <Label htmlFor="category">Category</Label>
        <NativeSelect id="category" name="category" required>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="description">What for</Label>
        <Input id="description" name="description" required maxLength={200} />
      </div>
      <PaymentFields id="expense" dueCents={0} money={money} kind="expense" />
    </FormDialog>
  );
}

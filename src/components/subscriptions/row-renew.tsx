"use client";

import { useState } from "react";
import { RenewDialog } from "./subscription-actions";

type Props = Omit<
  React.ComponentProps<typeof RenewDialog>,
  "small" | "defaultOpen" | "onClose"
>;

/**
 * Renew from a table row. The dialog is only built once asked for, so fifty
 * rows do not carry fifty forms. No icon: fifty of them cost 20 KB of HTML.
 */
export function RowRenew(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="sc-row-button sc-pressable"
        aria-label={`Renew ${props.planName} for ${props.memberName}`}
        onClick={() => setOpen(true)}
      >
        Renew
      </button>
      {open ? (
        <RenewDialog {...props} defaultOpen onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

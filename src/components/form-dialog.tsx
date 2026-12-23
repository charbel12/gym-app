"use client";

import { useState } from "react";
import { FaIcon } from "@/components/fa-icon";
import { FormError } from "@/components/form-fields";
import { Spinner } from "@/components/spinner";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Icon = React.ComponentProps<typeof FaIcon>["icon"];

/** A button that opens a form, and closes it once saved. */
export function FormDialog<Result>({
  trigger,
  triggerProps,
  title,
  submit,
  submitIcon,
  submitDisabled,
  action,
  success,
  defaultOpen = false,
  onClose,
  hideTrigger,
  children,
}: {
  trigger: React.ReactNode;
  triggerProps?: React.ComponentProps<typeof Button>;
  title: string;
  submit: string;
  submitIcon?: Icon;
  submitDisabled?: boolean;
  action: (formData: FormData) => Promise<Result>;
  success: string | ((result: Result) => string);
  defaultOpen?: boolean;
  onClose?: () => void;
  /** For a caller with its own button. */
  hideTrigger?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { error, pending, onSubmit, clearError } = useAction(action, {
    success,
    onSuccess: () => {
      setOpen(false);
      onClose?.();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          clearError();
          onClose?.();
        }
      }}
    >
      {hideTrigger ? null : (
        <DialogTrigger render={<Button {...triggerProps} />}>
          {trigger}
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          {children}
          <FormError>{error}</FormError>
          <Button
            type="submit"
            disabled={pending || submitDisabled}
            className="w-full"
          >
            {pending ? (
              <Spinner />
            ) : submitIcon ? (
              <FaIcon icon={submitIcon} />
            ) : null}
            {pending ? "Saving…" : submit}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/spinner";
import { cn } from "@/lib/utils";

export function SubmitButton({
  pendingLabel,
  children,
  className,
  disabled,
  spinnerClassName,
  ...props
}: React.ComponentProps<typeof Button> & {
  pendingLabel?: React.ReactNode;
  spinnerClassName?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={className}
      {...props}
    >
      {pending ? (
        <>
          <Spinner className={spinnerClassName} />
          {pendingLabel ?? children}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export function NativeSubmitButton({
  pendingLabel,
  children,
  className,
  disabled,
  ...props
}: React.ComponentProps<"button"> & {
  pendingLabel?: React.ReactNode;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending}
      className={cn(className)}
      {...props}
    >
      {pending ? (pendingLabel ?? children) : children}
    </button>
  );
}

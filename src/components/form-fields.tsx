import { cn } from "@/lib/utils";

export function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm max-sm:h-11",
        className,
      )}
      {...props}
    />
  );
}

export function PaymentMethodSelect(props: React.ComponentProps<"select">) {
  return (
    <NativeSelect name="method" defaultValue="cash" {...props}>
      <option value="cash">Cash</option>
      <option value="card">Card</option>
      <option value="transfer">Transfer</option>
    </NativeSelect>
  );
}

export function FormError({ children }: { children: React.ReactNode }) {
  return children ? (
    <p role="alert" className="w-full text-sm text-danger">
      {children}
    </p>
  ) : null;
}

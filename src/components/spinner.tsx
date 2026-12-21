import { cn } from "@/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "sc-spinner inline-block size-3.5 shrink-0 rounded-full border-2 border-current border-r-transparent",
        className,
      )}
    />
  );
}

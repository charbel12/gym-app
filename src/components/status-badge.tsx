import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const styles: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-800 border-transparent",
  paused: "bg-sky-100 text-sky-800 border-transparent",
  frozen: "bg-sky-100 text-sky-800 border-transparent",
  expired: "bg-red-100 text-red-800 border-transparent",
  cancelled: "bg-zinc-100 text-zinc-700 border-transparent",
  expiring: "bg-amber-100 text-amber-800 border-transparent",
  low: "bg-amber-100 text-amber-800 border-transparent",
  ok: "bg-emerald-100 text-emerald-800 border-transparent",
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const key = status.toLowerCase();
  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-md font-semibold capitalize",
        styles[key] ?? "bg-zinc-100 text-zinc-700",
        className,
      )}
    >
      {status}
    </Badge>
  );
}

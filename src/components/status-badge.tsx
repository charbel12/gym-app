import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const success = "bg-success-tint text-success";
const warning = "bg-warning-tint text-warning";
const danger = "bg-danger-tint text-danger";
const neutral = "bg-neutral-tint text-neutral";
const info = "bg-info-tint text-info";

/** Every status has a word; the color only repeats it. */
const styles: Record<string, [className: string, label: string]> = {
  active: [success, "Active"],
  ok: [success, "In stock"],
  expiring: [warning, "Expiring"],
  low: [warning, "Low stock"],
  expired: [danger, "Expired"],
  "check stock": [danger, "Check stock"],
  cancelled: [neutral, "Cancelled"],
  inactive: [neutral, "Inactive"],
  none: [neutral, "No plan"],
  frozen: [info, "Frozen"],
  paused: [info, "Paused"],
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const [tone, label] = styles[status.toLowerCase()] ?? [neutral, status];
  return (
    <Badge
      variant="outline"
      className={cn("border-transparent font-semibold", tone, className)}
    >
      {label}
    </Badge>
  );
}

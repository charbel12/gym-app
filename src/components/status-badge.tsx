import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Status chips stay in the black / white / yellow system. */
const styles: Record<string, string> = {
  active: "bg-[var(--sc-yellow)] text-[var(--sc-black)] border-transparent",
  paused: "bg-[#f0f0f0] text-[var(--sc-black)] border-transparent",
  frozen: "bg-[#f0f0f0] text-[var(--sc-black)] border-transparent",
  expired: "bg-[var(--sc-black)] text-white border-transparent",
  cancelled: "bg-[#f0f0f0] text-[var(--sc-subtle)] border-transparent",
  expiring: "bg-[#fff3bf] text-[var(--sc-black)] border-transparent",
  none: "bg-[#f0f0f0] text-[var(--sc-subtle)] border-transparent",
  "check stock": "bg-[var(--sc-black)] text-white border-transparent",
  low: "bg-[#fff3bf] text-[var(--sc-black)] border-transparent",
  ok: "bg-[var(--sc-yellow)] text-[var(--sc-black)] border-transparent",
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
        "rounded-sm font-semibold capitalize",
        styles[key] ?? "bg-[#f0f0f0] text-[var(--sc-black)]",
        className,
      )}
    >
      {key === "none" ? "No plan" : status}
    </Badge>
  );
}

import { formatMoney, type MoneySettings } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Money with figures of equal width, so columns line up. */
export function MoneyText({
  cents,
  money,
  className,
}: {
  cents: number;
  money: MoneySettings;
  className?: string;
}) {
  return (
    <span className={cn("tabular-nums", className)}>
      {formatMoney(cents, money)}
    </span>
  );
}

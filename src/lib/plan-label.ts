import { formatMoney, type MoneySettings } from "./money";

export function planOptions(
  plans: {
    id: number;
    name: string;
    durationDays: number;
    priceCents: number;
  }[],
  money: MoneySettings,
) {
  return plans.map((p) => ({
    id: p.id,
    priceCents: p.priceCents,
    label: `${p.name} · ${p.durationDays}d · ${formatMoney(p.priceCents, money)}`,
  }));
}

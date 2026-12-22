import { addDays, daysBetween } from "./dates";

/** Weeks start on Monday. */
export function periodPresets(today: string) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  return [
    { label: "Today", from: today, to: today },
    { label: "This week", from: addDays(today, -((weekday + 6) % 7)), to: today },
    { label: "This month", from: monthStart, to: today },
    {
      label: "Last month",
      from: `${lastMonthEnd.slice(0, 7)}-01`,
      to: lastMonthEnd,
    },
  ];
}

/** The same number of days, ending the day before `from`. */
export function previousPeriod(from: string, to: string) {
  const length = Math.max(0, daysBetween(from, to));
  const end = addDays(from, -1);
  return { from: addDays(end, -length), to: end };
}

export function compareIncome(now: number, before: number) {
  if (!before) return now ? "Nothing in the period before" : "No change";
  const percent = Math.round(((now - before) / before) * 100);
  if (!percent) return "Same as the period before";
  return `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"} than before`;
}

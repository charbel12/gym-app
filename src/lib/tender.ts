import { normalizeCurrency, type DisplayCurrency } from "./money";

/**
 * What was handed over is counted in USD cents or in whole Lebanese pounds.
 * Balances are always USD cents.
 */
export function fullAmount(
  usdCents: number,
  currency: DisplayCurrency,
  rate: number,
) {
  return currency === "LBP" ? Math.round((usdCents / 100) * rate) : usdCents;
}

/**
 * The USD value of a tender. Paying exactly the price as shown in pounds pays
 * the exact price, so rounding never leaves a one-cent debt.
 */
export function tenderedToUsdCents(
  tendered: number,
  currency: DisplayCurrency,
  rate: number,
  dueCents: number,
) {
  if (currency === "USD") return tendered;
  if (tendered === fullAmount(dueCents, "LBP", rate)) return dueCents;
  return Math.round((tendered * 100) / rate);
}

/** A typed amount as a tender, or null when it is not a usable number. */
export function parseTendered(value: string, currency: string) {
  const text = value.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const amount = Number(text);
  return Math.round(
    normalizeCurrency(currency) === "LBP" ? amount : amount * 100,
  );
}

/** The text to put in an amount box for a tender. */
export function tenderedInput(tendered: number, currency: DisplayCurrency) {
  return currency === "LBP" ? String(tendered) : (tendered / 100).toFixed(2);
}

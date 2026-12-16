export type DisplayCurrency = "USD" | "LBP";

export const DEFAULT_USD_TO_LBP = 89500;

export type MoneySettings = {
  currency: string;
  usdToLbpRate: number;
};

export function normalizeCurrency(currency: string): DisplayCurrency {
  return currency === "LBP" ? "LBP" : "USD";
}

/** Convert a USD-cents amount into the display currency's major units. */
export function usdCentsToDisplay(
  usdCents: number,
  currency: string,
  usdToLbpRate = DEFAULT_USD_TO_LBP,
) {
  const usd = usdCents / 100;
  if (normalizeCurrency(currency) === "LBP") {
    return Math.round(usd * usdToLbpRate);
  }
  return usd;
}

/** Parse a form amount entered in the current display currency into USD cents. */
export function displayToUsdCents(
  value: string | number,
  currency: string,
  usdToLbpRate = DEFAULT_USD_TO_LBP,
) {
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  if (Number.isNaN(n)) return 0;
  if (normalizeCurrency(currency) === "LBP") {
    const rate = usdToLbpRate > 0 ? usdToLbpRate : DEFAULT_USD_TO_LBP;
    return Math.round((n / rate) * 100);
  }
  return Math.round(n * 100);
}

/** @deprecated use displayToUsdCents — kept for call sites that always enter USD */
export function dollarsToCents(value: string | number) {
  return displayToUsdCents(value, "USD");
}

export function formatMoney(
  usdCents: number,
  currencyOrSettings: string | MoneySettings = "USD",
  rateArg?: number,
) {
  const currency =
    typeof currencyOrSettings === "string"
      ? normalizeCurrency(currencyOrSettings)
      : normalizeCurrency(currencyOrSettings.currency);
  const rate =
    typeof currencyOrSettings === "string"
      ? (rateArg ?? DEFAULT_USD_TO_LBP)
      : currencyOrSettings.usdToLbpRate || DEFAULT_USD_TO_LBP;

  const amount = usdCentsToDisplay(usdCents, currency, rate);

  if (currency === "LBP") {
    return new Intl.NumberFormat("en-LB", {
      style: "currency",
      currency: "LBP",
      maximumFractionDigits: 0,
    }).format(amount);
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function currencyLabel(currency: string) {
  return normalizeCurrency(currency) === "LBP" ? "LBP" : "USD";
}

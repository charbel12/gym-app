/** A difference above $1, or its value in pounds, has to be explained. */
export function needsNote(
  differenceUsdCents: number,
  differenceLbp: number,
  rate: number,
) {
  return Math.abs(differenceUsdCents) > 100 || Math.abs(differenceLbp) > rate;
}

/** One row per gym and date, so two devices cannot make two. */
export const closingId = (date: string) => Number(date.replaceAll("-", ""));

export const formatUsd = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );

export const formatLbp = (pounds: number) =>
  `LBP ${pounds.toLocaleString("en-US")}`;

/**
 * Upper-cases the first letter of each word and leaves the rest as typed, so
 * "McCoy" and "BCAA" survive.
 */
export function capitalizeName(value: string) {
  return value.replace(
    /(^|[\s\-/(])(\p{Ll})/gu,
    (_, before: string, letter: string) => before + letter.toUpperCase(),
  );
}

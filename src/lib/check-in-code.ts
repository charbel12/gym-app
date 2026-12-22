/** No 0/O, 1/I/L: a code is sometimes read aloud or typed. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 10;

export function newCheckInCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // The slight bias towards early letters does not matter for a member card.
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join(
    "",
  );
}

export const looksLikeCode = (value: string) =>
  value.length === CODE_LENGTH &&
  [...value.toUpperCase()].every((c) => CODE_ALPHABET.includes(c));

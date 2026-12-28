const PHONE_CHARS = /^[+\d\s()./-]+$/;
const ARABIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;

/**
 * A number as WhatsApp wants it, digits only with the country code, or null
 * when what was typed cannot be one.
 */
export function toWhatsAppNumber(
  raw: string | null | undefined,
  countryCode: string,
) {
  const text = (raw ?? "")
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) % 16))
    .trim();
  if (!PHONE_CHARS.test(text)) return null;
  let digits = text.replace(/\D/g, "");
  // "(+961) …" is international too.
  if (!/^\D*\+/.test(text)) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = countryCode + digits.slice(1);
    else if (!(digits.startsWith(countryCode) && digits.length >= 10)) {
      digits = countryCode + digits;
    }
  }
  // "+961 03 …": the leading 0 is only dialled inside the country.
  if (digits.startsWith(`${countryCode}0`)) {
    digits = countryCode + digits.slice(countryCode.length + 1);
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

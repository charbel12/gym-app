export const DEFAULT_REMINDER_TEMPLATE =
  "Hi {name}, your {plan} membership at {gym} ends on {date}. Reply here to renew.";
export const DEFAULT_COUNTRY_CODE = "961";
export const PLACEHOLDERS = ["name", "plan", "gym", "date"] as const;

export type ReminderValues = Record<(typeof PLACEHOLDERS)[number], string>;

const PLACEHOLDER = /\{([^{}]*)\}/g;

export function unknownPlaceholders(template: string) {
  const known: readonly string[] = PLACEHOLDERS;
  return [...template.matchAll(PLACEHOLDER)]
    .filter((match) => !known.includes(match[1]))
    .map((match) => match[0]);
}

export function renderReminder(template: string, values: ReminderValues) {
  return template.replace(
    PLACEHOLDER,
    (whole, key) => values[key as keyof ReminderValues] ?? whole,
  );
}

/** "3 January 2027", as written to a member. */
export function longDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** Opens WhatsApp with the message ready; a person presses Send. */
export function whatsappLink(number: string, text: string) {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

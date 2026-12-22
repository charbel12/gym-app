import { tzOffset } from "@date-fns/tz";

/**
 * The gym's calendar. Instants are stored as UTC ISO strings; calendar dates as
 * `YYYY-MM-DD`, and arithmetic on those is done in UTC so no clock change can
 * move them.
 */
export const DEFAULT_TIMEZONE = "Asia/Beirut";
const DAY_MS = 86_400_000;

function zone(timeZone: string | null | undefined) {
  if (timeZone && !Number.isNaN(tzOffset(timeZone, new Date()))) {
    return timeZone;
  }
  return DEFAULT_TIMEZONE;
}

export function isDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

/** The gym's date at an instant. */
export function gymDate(instant: string | Date, timeZone?: string | null) {
  const at = new Date(instant);
  const offset = tzOffset(zone(timeZone), at);
  return new Date(at.getTime() + offset * 60_000).toISOString().slice(0, 10);
}

export const gymToday = (timeZone?: string | null) =>
  gymDate(new Date(), timeZone);

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

/** The first instant of a gym date, even where clocks skip over midnight. */
function startOfDay(date: string, timeZone: string) {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const candidates = [midnight - DAY_MS, midnight + DAY_MS]
    .map((near) => midnight - tzOffset(timeZone, new Date(near)) * 60_000)
    .filter((at) => gymDate(new Date(at), timeZone) === date);
  return new Date(Math.min(...candidates)).toISOString();
}

/** UTC bounds of a gym date: `start <= instant < end`. */
export function gymDayRange(date: string, timeZone?: string | null) {
  const tz = zone(timeZone);
  return { start: startOfDay(date, tz), end: startOfDay(addDays(date, 1), tz) };
}

/**
 * The instant a wall clock in the gym shows `date` and `HH:mm`. Used for class
 * times, which stay at the same local hour across clock changes.
 */
export function gymInstant(
  date: string,
  time: string,
  timeZone?: string | null,
) {
  const tz = zone(timeZone);
  const wall = Date.parse(`${date}T${time}:00Z`);
  const guess = wall - tzOffset(tz, new Date(wall)) * 60_000;
  return new Date(wall - tzOffset(tz, new Date(guess)) * 60_000).toISOString();
}

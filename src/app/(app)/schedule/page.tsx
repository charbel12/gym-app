import Link from "next/link";
import { faArrowLeft, faArrowRight, faGear } from "@fortawesome/free-solid-svg-icons";
import { ScheduleDialog } from "@/components/classes/class-forms";
import { FaIcon } from "@/components/fa-icon";
import { PageHeader } from "@/components/page-header";
import { CLASS_COLORS, type ClassColor } from "@/lib/classes";
import { addDays, gymDate, isDate } from "@/lib/dates";
import { getActor, isOwnerRole } from "@/lib/permissions";
import {
  getSettings,
  getToday,
  listClassTypes,
  listCoaches,
  listSessions,
} from "@/lib/queries";
import { cn } from "@/lib/utils";

const link =
  "sc-pressable inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:border-ink max-sm:min-h-11";

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = await searchParams;
  const today = await getToday();
  const chosen = isDate(week) ? week : today;
  // Weeks run Monday to Sunday.
  const weekday = (new Date(`${chosen}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(chosen, -weekday);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const settings = await getSettings();
  const sessions = await listSessions(monday, addDays(monday, 7));
  const actor = await getActor();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const types = owner ? (await listClassTypes()).filter((t) => t.active) : [];
  const coaches = owner ? (await listCoaches()).filter((c) => c.active) : [];
  const time = new Intl.DateTimeFormat("en-GB", {
    timeStyle: "short",
    timeZone: settings.timezone,
  });
  const dayName = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

  return (
    <div>
      <PageHeader
        title="Classes"
        description={`Week of ${monday}`}
        action={
          owner ? (
            <div className="flex flex-wrap gap-2">
              <Link href="/schedule/setup" className={link}>
                <FaIcon icon={faGear} />
                Classes and coaches
              </Link>
              {types.length ? (
                <ScheduleDialog
                  types={types}
                  coaches={coaches}
                  date={chosen < today ? today : chosen}
                />
              ) : null}
            </div>
          ) : null
        }
      />

      <nav aria-label="Week" className="mb-4 flex flex-wrap gap-2">
        <Link href={`/schedule?week=${addDays(monday, -7)}`} className={link}>
          <FaIcon icon={faArrowLeft} />
          Previous
        </Link>
        <Link href="/schedule" className={link}>
          This week
        </Link>
        <Link href={`/schedule?week=${addDays(monday, 7)}`} className={link}>
          Next
          <FaIcon icon={faArrowRight} />
        </Link>
      </nav>

      {/* One column of days on a phone, seven side by side on a wide screen. */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {days.map((day) => {
          const own = sessions.filter(
            (s) => gymDate(s.startsAt, settings.timezone) === day,
          );
          return (
            <section
              key={day}
              className={cn(
                "rounded-lg border bg-surface p-2",
                day === today ? "border-ink" : "border-line",
              )}
            >
              <h2 className="mb-2 px-1 text-sm font-semibold">
                {dayName.format(new Date(`${day}T00:00:00Z`))}
                {day === today ? " · Today" : ""}
              </h2>
              {own.length === 0 ? (
                <p className="px-1 text-xs text-subtle">No classes</p>
              ) : (
                <ul className="space-y-2">
                  {own.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={`/schedule/${s.id}`}
                        prefetch={false}
                        className="flex gap-2 rounded-lg border border-line p-2 text-sm hover:border-ink"
                      >
                        <span
                          className={cn(
                            "w-1.5 shrink-0 rounded-full",
                            CLASS_COLORS[s.color as ClassColor] ?? "bg-brand",
                          )}
                        />
                        <span className="min-w-0">
                          <span
                            className={cn(
                              "block font-medium",
                              s.cancelledAt && "line-through",
                            )}
                          >
                            {time.format(new Date(s.startsAt))} {s.name}
                          </span>
                          <span className="block text-xs text-subtle">
                            {s.coach ?? "No coach"}
                          </span>
                          <span
                            className={cn(
                              "block text-xs tabular-nums",
                              s.taken > s.capacity && !s.cancelledAt
                                ? "font-semibold text-danger"
                                : "text-subtle",
                            )}
                          >
                            {s.cancelledAt
                              ? "Cancelled"
                              : `${s.taken} of ${s.capacity}${s.taken > s.capacity ? " · Over capacity" : ""}${s.waiting ? ` · ${s.waiting} waiting` : ""}`}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import {
  faArrowLeft,
  faBan,
  faComment,
  faMagnifyingGlass,
} from "@fortawesome/free-solid-svg-icons";
import {
  BookButton,
  BookingButton,
  ConfirmPlaceButton,
} from "@/components/classes/class-forms";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FaIcon } from "@/components/fa-icon";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { cancelClassAction } from "@/lib/actions";
import { BOOKING_LABELS, HOLDS_PLACE } from "@/lib/classes";
import { gymDate } from "@/lib/dates";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { toWhatsAppNumber } from "@/lib/phone";
import { getSession, getSettings, listMembers } from "@/lib/queries";
import { whatsappLink } from "@/lib/reminder";

export default async function ClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const data = await getSession(Number((await params).id));
  if (!data) notFound();
  const { session, bookings } = data;
  const q = (await searchParams).q?.trim() ?? "";
  const settings = await getSettings();
  const actor = await getActor();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const date = gymDate(session.startsAt, settings.timezone);
  const when = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: settings.timezone,
  }).format(new Date(session.startsAt));

  const placed = bookings.filter((b) => HOLDS_PLACE.includes(b.status));
  const waiting = bookings.filter((b) => b.status === "waitlist");
  const left = session.capacity - placed.length;
  const listed = new Set(
    bookings.filter((b) => b.status !== "cancelled").map((b) => b.memberId),
  );
  const found = q.length > 1 ? (await listMembers(q)).rows.slice(0, 8) : [];
  const message = `Hello, the ${session.name} class at ${settings.gymName} on ${when} is cancelled. Your class credit has been returned.`;

  return (
    <div className="max-w-3xl">
      <Link
        href={`/schedule?week=${date}`}
        className="mb-2 inline-flex min-h-8 items-center gap-2 text-sm text-subtle hover:underline max-sm:min-h-11"
      >
        <FaIcon icon={faArrowLeft} />
        Classes
      </Link>
      <PageHeader
        title={session.name}
        description={`${when} · ${session.coach ?? "No coach"}`}
        action={
          owner && !session.cancelledAt ? (
            <ConfirmDialog
              trigger={
                <>
                  <FaIcon icon={faBan} />
                  Cancel class
                </>
              }
              label="Cancel this class"
              title="Cancel this class?"
              confirm="Cancel class"
              action={cancelClassAction}
              fields={{ sessionId: String(session.id) }}
              success="Class cancelled"
            >
              Every credit is returned. You will get the list of members to tell.
            </ConfirmDialog>
          ) : null
        }
      />

      {session.cancelledAt ? (
        <Panel title="Cancelled. Tell these members">
          {listed.size === 0 ? (
            <p className="text-sm text-subtle">Nobody was booked.</p>
          ) : (
            <ul className="divide-y divide-line">
              {bookings
                .filter((b) => b.status !== "cancelled")
                .map((b) => {
                  const number = toWhatsAppNumber(
                    b.phone,
                    settings.defaultCountryCode,
                  );
                  return (
                    <li
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span className="font-medium">{b.name}</span>
                      {number ? (
                        <a
                          href={whatsappLink(number, message)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-8 items-center gap-2 underline max-sm:min-h-11"
                        >
                          <FaIcon icon={faComment} />
                          WhatsApp
                        </a>
                      ) : (
                        <span className="text-subtle">
                          {b.phone ?? "No phone"}
                        </span>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
        </Panel>
      ) : (
        <div className="space-y-4">
          <p
            className={
              left < 0 ? "font-semibold text-danger" : "text-sm font-medium"
            }
          >
            {left < 0
              ? `Over capacity by ${-left}. Decide who stays.`
              : `${left} of ${session.capacity} places left`}
          </p>

          <Panel title="Booked">
            {placed.length === 0 ? (
              <p className="text-sm text-subtle">Nobody yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {placed.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center gap-2 py-2 text-sm"
                  >
                    <Link
                      href={`/members/${b.memberId}`}
                      prefetch={false}
                      className="min-w-0 flex-1 font-medium hover:underline"
                    >
                      {b.name}
                    </Link>
                    <span className="text-xs text-subtle">
                      {BOOKING_LABELS[b.status]}
                    </span>
                    {b.status !== "attended" ? (
                      <BookingButton
                        bookingId={b.id}
                        status="attended"
                        label="Attended"
                        name={b.name}
                      />
                    ) : null}
                    {b.status === "booked" ? (
                      <>
                        <BookingButton
                          bookingId={b.id}
                          status="no_show"
                          label="No-show"
                          name={b.name}
                        />
                        <BookingButton
                          bookingId={b.id}
                          status="cancelled"
                          label="Cancel"
                          name={b.name}
                        />
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {waiting.length ? (
            <Panel title="Waiting list">
              <ul className="divide-y divide-line">
                {waiting.map((b, i) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center gap-2 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 font-medium">
                      {b.name}
                      {i === 0 && left > 0 ? (
                        <span className="block text-xs text-success">
                          Suggested: a place is open
                        </span>
                      ) : null}
                    </span>
                    {left > 0 ? <ConfirmPlaceButton bookingId={b.id} /> : null}
                    <BookingButton
                      bookingId={b.id}
                      status="cancelled"
                      label="Remove"
                      name={b.name}
                    />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel title="Add a member">
            <form className="flex flex-wrap gap-2">
              <Input
                name="q"
                defaultValue={q}
                aria-label="Name or phone"
                placeholder="Name or phone"
                className="min-w-0 flex-1"
              />
              <SubmitButton variant="secondary" pendingLabel="Searching…">
                <FaIcon icon={faMagnifyingGlass} />
                Find
              </SubmitButton>
            </form>
            {q.length > 1 ? (
              <ul className="mt-2 divide-y divide-line">
                {found.length === 0 ? (
                  <li className="py-2 text-sm text-subtle">No member matches.</li>
                ) : null}
                {found.map((m) => (
                  <li
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  >
                    <span className="font-medium">{m.fullName}</span>
                    {listed.has(m.id) ? (
                      <span className="text-subtle">On the list</span>
                    ) : (
                      <BookButton
                        sessionId={session.id}
                        member={{ id: m.id, name: m.fullName }}
                        full={left <= 0}
                      />
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
        </div>
      )}
    </div>
  );
}

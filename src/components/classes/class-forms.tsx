"use client";

import { faPen, faPlus } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import { FormError, NativeSelect } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/components/use-action";
import {
  bookClassAction,
  confirmWaitingAction,
  saveClassTypeAction,
  saveCoachAction,
  scheduleClassAction,
  updateBookingAction,
} from "@/lib/actions";
import { CLASS_COLORS } from "@/lib/classes";

type Named = { id: number; name: string };

function Field({
  name,
  label,
  ...props
}: React.ComponentProps<typeof Input> & { name: string; label: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...props} />
    </div>
  );
}

function Active({ on }: { on: boolean }) {
  return (
    <label className="flex min-h-8 items-center gap-2 max-sm:min-h-11">
      <input
        type="checkbox"
        name="active"
        defaultChecked={on}
        className="size-4 accent-ink"
      />
      Active
    </label>
  );
}

const trigger = (editing: boolean, label: string) => (
  <>
    <FaIcon icon={editing ? faPen : faPlus} />
    {editing ? "Edit" : label}
  </>
);

export function CoachDialog({
  coach,
}: {
  coach?: Named & { phone: string | null; active: boolean };
}) {
  return (
    <FormDialog
      trigger={trigger(Boolean(coach), "Add coach")}
      triggerProps={
        coach
          ? {
              size: "sm",
              variant: "secondary",
              "aria-label": `Edit ${coach.name}`,
            }
          : undefined
      }
      title={coach ? "Edit coach" : "Add coach"}
      submit="Save coach"
      action={saveCoachAction}
      success="Coach saved"
    >
      <input type="hidden" name="id" value={coach?.id ?? ""} />
      <Field name="name" label="Name" required defaultValue={coach?.name} />
      <Field name="phone" label="Phone" defaultValue={coach?.phone ?? ""} />
      <Active on={coach?.active ?? true} />
    </FormDialog>
  );
}

export function ClassTypeDialog({
  type,
}: {
  type?: Named & {
    durationMinutes: number;
    capacity: number;
    color: string;
    active: boolean;
  };
}) {
  return (
    <FormDialog
      trigger={trigger(Boolean(type), "Add class")}
      triggerProps={
        type
          ? {
              size: "sm",
              variant: "secondary",
              "aria-label": `Edit ${type.name}`,
            }
          : { variant: "secondary" }
      }
      title={type ? "Edit class" : "Add class"}
      submit="Save class"
      action={saveClassTypeAction}
      success="Class saved"
    >
      <input type="hidden" name="id" value={type?.id ?? ""} />
      <Field name="name" label="Name" required defaultValue={type?.name} />
      <div className="grid grid-cols-2 gap-2">
        <Field
          name="durationMinutes"
          label="Minutes"
          type="number"
          min={1}
          required
          defaultValue={type?.durationMinutes ?? 60}
        />
        <Field
          name="capacity"
          label="Places"
          type="number"
          min={1}
          required
          defaultValue={type?.capacity ?? 12}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="color">Color on the schedule</Label>
        <NativeSelect id="color" name="color" defaultValue={type?.color}>
          {Object.keys(CLASS_COLORS).map((color) => (
            <option key={color}>{color}</option>
          ))}
        </NativeSelect>
      </div>
      <Active on={type?.active ?? true} />
    </FormDialog>
  );
}

export function ScheduleDialog({
  types,
  coaches,
  date,
}: {
  types: Named[];
  coaches: Named[];
  date: string;
}) {
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={faPlus} />
          Schedule class
        </>
      }
      title="Schedule class"
      submit="Add to schedule"
      action={scheduleClassAction}
      success="Added to the schedule"
    >
      <div className="space-y-1">
        <Label htmlFor="classTypeId">Class</Label>
        <NativeSelect id="classTypeId" name="classTypeId" required>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="coachId">Coach</Label>
        <NativeSelect id="coachId" name="coachId">
          <option value="">No coach</option>
          {coaches.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field name="date" label="Day" type="date" required defaultValue={date} />
        <Field name="time" label="Time" type="time" required />
      </div>
      <Field
        name="weeks"
        label="Repeat weekly for this many weeks"
        type="number"
        min={1}
        max={52}
        defaultValue={1}
      />
    </FormDialog>
  );
}

/** Book a member, asking for a reason if they would be refused. */
export function BookButton({
  sessionId,
  member,
  full,
}: {
  sessionId: number;
  member: Named;
  full: boolean;
}) {
  const { error, pending, onSubmit } = useAction(bookClassAction, {
    success: full ? "Added to the waiting list" : "Booked",
  });
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="memberId" value={member.id} />
      {error ? (
        <Input
          name="reason"
          required
          aria-label={`Reason to book ${member.name} anyway`}
          placeholder="Reason to book anyway"
          className="w-52"
        />
      ) : null}
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {error ? "Book anyway" : full ? "Add to waiting list" : "Book"}
      </Button>
      <FormError>{error}</FormError>
    </form>
  );
}

export function ConfirmPlaceButton({ bookingId }: { bookingId: number }) {
  const { error, pending, onSubmit } = useAction(confirmWaitingAction, {
    success: "Place given",
  });
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="bookingId" value={bookingId} />
      {error ? (
        <Input
          name="reason"
          required
          aria-label="Reason to give the place anyway"
          placeholder="Reason"
          className="w-40"
        />
      ) : null}
      <Button type="submit" size="sm" disabled={pending}>
        Give place
      </Button>
      <FormError>{error}</FormError>
    </form>
  );
}

export function BookingButton({
  bookingId,
  status,
  label,
  name,
}: {
  bookingId: number;
  status: "attended" | "no_show" | "cancelled";
  label: string;
  name: string;
}) {
  const { error, pending, onSubmit } = useAction(updateBookingAction, {
    success: "Saved",
  });
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="bookingId" value={bookingId} />
      <input type="hidden" name="status" value={status} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        disabled={pending}
        aria-label={`${label}: ${name}`}
      >
        {label}
      </Button>
      <FormError>{error}</FormError>
    </form>
  );
}

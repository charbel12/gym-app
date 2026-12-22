"use client";

import {
  faFloppyDisk,
  faPen,
  faPlus,
  faUserPlus,
} from "@fortawesome/free-solid-svg-icons";
import { createMemberAction, updateMemberAction } from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { FormDialog } from "@/components/form-dialog";
import {
  NativeSelect,
  PaymentMethodSelect,
} from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Member = {
  id: number;
  fullName: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: string;
};

export function MemberForms({
  mode,
  member,
  plans = [],
  defaultOpen,
}: {
  mode: "create" | "edit";
  member?: Member;
  plans?: { id: number; label: string }[];
  defaultOpen?: boolean;
}) {
  const create = mode === "create";
  return (
    <FormDialog
      trigger={
        <>
          <FaIcon icon={create ? faPlus : faPen} />
          {create ? "Add member" : "Edit member"}
        </>
      }
      triggerProps={{ variant: create ? "default" : "secondary" }}
      title={create ? "Add member" : "Edit member"}
      submit={create ? "Create & start plan" : "Save"}
      submitIcon={create ? faUserPlus : faFloppyDisk}
      submitDisabled={create && plans.length === 0}
      action={create ? createMemberAction : updateMemberAction}
      success={create ? "Member added" : "Member saved"}
      defaultOpen={defaultOpen}
    >
      {member ? <input type="hidden" name="id" value={member.id} /> : null}
      <div className="space-y-1">
        <Label htmlFor="fullName">Full name</Label>
        <Input
          id="fullName"
          name="fullName"
          required
          defaultValue={member?.fullName}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          defaultValue={member?.email ?? ""}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="phone">Phone (WhatsApp)</Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          defaultValue={member?.phone ?? ""}
          placeholder="+961…"
        />
      </div>
      {create ? (
        <>
          <div className="space-y-1">
            <Label htmlFor="planId">Plan</Label>
            <NativeSelect id="planId" name="planId" required>
              {plans.length === 0 ? (
                <option value="">No active plans — create one first</option>
              ) : (
                plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))
              )}
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="method">Payment method</Label>
            <PaymentMethodSelect id="method" />
            <p className="text-xs text-subtle">
              Creates the member, starts the subscription, and records the first
              payment.
            </p>
          </div>
        </>
      ) : (
        <div className="space-y-1">
          <Label htmlFor="status">Status</Label>
          <NativeSelect
            id="status"
            name="status"
            defaultValue={member?.status === "paused" ? "paused" : "active"}
          >
            <option value="active">Follow the subscriptions</option>
            <option value="paused">Paused</option>
          </NativeSelect>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor="notes">Notes</Label>
        <Textarea
          id="notes"
          name="notes"
          defaultValue={member?.notes ?? ""}
          rows={3}
        />
      </div>
    </FormDialog>
  );
}

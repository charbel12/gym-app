"use client";

import { useState } from "react";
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
} from "@/components/form-fields";
import { PaymentFields } from "@/components/payment-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { MoneySettings } from "@/lib/money";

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
  money,
  defaultOpen,
}: {
  mode: "create" | "edit";
  member?: Member;
  plans?: { id: number; label: string; priceCents: number }[];
  money?: MoneySettings;
  defaultOpen?: boolean;
}) {
  const create = mode === "create";
  const [planId, setPlanId] = useState(plans[0]?.id);
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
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
            <NativeSelect
              id="planId"
              name="planId"
              required
              value={plan?.id ?? ""}
              onChange={(e) => setPlanId(Number(e.target.value))}
            >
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
          {plan && money ? (
            <PaymentFields
              key={plan.id}
              id="new-member"
              dueCents={plan.priceCents}
              money={money}
            />
          ) : null}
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

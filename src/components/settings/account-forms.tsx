"use client";

import {
  changePasswordAction,
  createDeskUserAction,
  resetDeskPasswordAction,
  setUsdToLbpRateAction,
} from "@/lib/actions";
import { FormError } from "@/components/form-fields";
import { Spinner } from "@/components/spinner";
import { useAction } from "@/components/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function Save({ pending, children }: { pending: boolean; children: string }) {
  return (
    <Button type="submit" variant="secondary" disabled={pending}>
      {pending ? <Spinner /> : null}
      {pending ? "Saving…" : children}
    </Button>
  );
}

export function ExchangeRateForm({ rate }: { rate: number }) {
  const { error, pending, onSubmit } = useAction(setUsdToLbpRateAction, {
    success: "Exchange rate saved",
  });
  return (
    <form
      key={rate}
      onSubmit={onSubmit}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="space-y-1">
        <Label htmlFor="usdToLbpRate">LBP per 1 USD</Label>
        <Input
          id="usdToLbpRate"
          name="usdToLbpRate"
          type="number"
          min={1}
          step={1}
          required
          defaultValue={rate}
          className="w-40 tabular-nums"
        />
      </div>
      <Save pending={pending}>Save rate</Save>
      <FormError>{error}</FormError>
    </form>
  );
}

export function ChangePasswordForm() {
  const { error, pending, onSubmit } = useAction(changePasswordAction, {
    success: "Password updated",
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="currentPassword">Current password</Label>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="nextPassword">New password</Label>
        <Input
          id="nextPassword"
          name="nextPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
      </div>
      <FormError>{error}</FormError>
      <Save pending={pending}>Change password</Save>
    </form>
  );
}

export function AddDeskUserForm() {
  const { error, pending, onSubmit } = useAction(createDeskUserAction, {
    success: "Desk user added",
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="deskEmail">Desk email</Label>
        <Input
          id="deskEmail"
          name="email"
          type="email"
          required
          placeholder="desk@springclub.local"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="deskPassword">Temporary password</Label>
        <Input
          id="deskPassword"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
      </div>
      <FormError>{error}</FormError>
      <Save pending={pending}>Add desk user</Save>
    </form>
  );
}

export function ResetDeskPasswordForm({ userId }: { userId: number }) {
  const { error, pending, onSubmit } = useAction(resetDeskPasswordAction, {
    success: "Desk password reset",
  });
  return (
    <form onSubmit={onSubmit} className="mt-2 flex flex-wrap items-end gap-2">
      <input type="hidden" name="userId" value={userId} />
      <div className="min-w-44 flex-1 space-y-1">
        <Label htmlFor={`reset-${userId}`}>New desk password</Label>
        <Input
          id={`reset-${userId}`}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
      </div>
      <Save pending={pending}>Reset</Save>
      <FormError>{error}</FormError>
    </form>
  );
}

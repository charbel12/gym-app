"use client";

import { useState, useTransition } from "react";
import {
  changePasswordAction,
  createDeskUserAction,
  resetDeskPasswordAction,
} from "@/lib/actions";
import { Spinner } from "@/components/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChangePasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-3"
      action={(fd) => {
        setError(null);
        setOk(false);
        startTransition(async () => {
          const result = await changePasswordAction(fd);
          if (result && "error" in result && result.error) {
            setError(result.error);
            return;
          }
          setOk(true);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="currentPassword">Current password</Label>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          required
          className="h-9"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="nextPassword">New password</Label>
        <Input
          id="nextPassword"
          name="nextPassword"
          type="password"
          required
          minLength={8}
          className="h-9"
        />
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {ok ? (
        <p className="text-sm text-[var(--sc-subtle)]">Password updated.</p>
      ) : null}
      <Button
        type="submit"
        disabled={pending}
        className="bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
      >
        {pending ? <Spinner /> : null}
        {pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}

export function AddDeskUserForm() {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-3"
      action={(fd) => {
        setError(null);
        setOk(false);
        startTransition(async () => {
          const result = await createDeskUserAction(fd);
          if (result && "error" in result && result.error) {
            setError(result.error);
            return;
          }
          setOk(true);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="deskEmail">Desk email</Label>
        <Input
          id="deskEmail"
          name="email"
          type="email"
          required
          className="h-9"
          placeholder="desk@springclub.local"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="deskPassword">Temporary password</Label>
        <Input
          id="deskPassword"
          name="password"
          type="password"
          required
          minLength={8}
          className="h-9"
        />
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {ok ? (
        <p className="text-sm text-[var(--sc-subtle)]">Desk user added.</p>
      ) : null}
      <Button
        type="submit"
        disabled={pending}
        className="bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
      >
        {pending ? <Spinner /> : null}
        {pending ? "Saving…" : "Add desk user"}
      </Button>
    </form>
  );
}

export function ResetDeskPasswordForm({ userId }: { userId: number }) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      action={(fd) => {
        setError(null);
        setOk(false);
        startTransition(async () => {
          const result = await resetDeskPasswordAction(fd);
          if (result && "error" in result && result.error) {
            setError(result.error);
            return;
          }
          setOk(true);
        });
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      <div className="min-w-[180px] flex-1 space-y-1">
        <Label htmlFor={`reset-${userId}`}>New desk password</Label>
        <Input
          id={`reset-${userId}`}
          name="password"
          type="password"
          required
          minLength={8}
          className="h-8"
        />
      </div>
      <Button type="submit" size="sm" variant="secondary" className="border" disabled={pending}>
        {pending ? <Spinner /> : null}
        {pending ? "Saving…" : "Reset"}
      </Button>
      {error ? <p className="w-full text-sm text-red-600">{error}</p> : null}
      {ok ? (
        <p className="w-full text-sm text-[var(--sc-subtle)]">Desk password reset.</p>
      ) : null}
    </form>
  );
}

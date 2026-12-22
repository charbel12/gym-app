"use client";

import { useState } from "react";
import { FormError } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import { setReminderSettingsAction } from "@/lib/actions";
import {
  PLACEHOLDERS,
  renderReminder,
  unknownPlaceholders,
} from "@/lib/reminder";

export function ReminderForm({
  template,
  countryCode,
  gymName,
}: {
  template: string;
  countryCode: string;
  gymName: string;
}) {
  const [text, setText] = useState(template);
  const unknown = unknownPlaceholders(text);
  const { error, pending, onSubmit } = useAction(setReminderSettingsAction, {
    success: "Reminder message saved",
  });

  return (
    // Not reset after saving: the fields already hold what was saved.
    <form onSubmit={onSubmit} onReset={(e) => e.preventDefault()}>
      <div className="space-y-1">
        <Label htmlFor="template">Message</Label>
        <Textarea
          id="template"
          name="template"
          dir="auto"
          rows={3}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby="template-help"
        />
        <p id="template-help" className="text-xs text-subtle">
          You can use {PLACEHOLDERS.map((p) => `{${p}}`).join(", ")}.
        </p>
      </div>
      {unknown.length ? (
        <p className="mt-2 text-sm text-danger">
          Unknown placeholder: {unknown.join(", ")}
        </p>
      ) : (
        <p
          dir="auto"
          className="mt-2 rounded-lg bg-neutral-tint p-3 text-sm whitespace-pre-wrap"
        >
          {renderReminder(text, {
            name: "Maya",
            plan: "Monthly",
            gym: gymName,
            date: "3 January 2027",
          })}
        </p>
      )}
      <div className="mt-3 max-w-40 space-y-1">
        <Label htmlFor="countryCode">Country code</Label>
        <Input
          id="countryCode"
          name="countryCode"
          inputMode="numeric"
          defaultValue={countryCode}
        />
      </div>
      <FormError>{error}</FormError>
      <Button
        type="submit"
        variant="secondary"
        className="mt-3"
        disabled={pending || unknown.length > 0}
      >
        Save message
      </Button>
    </form>
  );
}

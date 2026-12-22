"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  faCircleCheck,
  faCircleExclamation,
  faCircleXmark,
  faClockRotateLeft,
} from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormError } from "@/components/form-fields";
import { RenewDialog } from "@/components/subscriptions/subscription-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CheckInResult } from "@/data/mutations";
import { checkInAction } from "@/lib/actions";
import type { MoneySettings } from "@/lib/money";
import { cn } from "@/lib/utils";

type Answer = CheckInResult;
type Choice = { id: number; name: string; phone: string | null };

const RESET_MS = 4000;
const REPEAT_SCAN_MS = 3000;

const tones = {
  green: ["bg-success-tint text-success", faCircleCheck],
  amber: ["bg-warning-tint text-warning", faCircleExclamation],
  red: ["bg-danger-tint text-danger", faCircleXmark],
  repeat: ["bg-info-tint text-info", faClockRotateLeft],
} as const;

function beep(good: boolean) {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    tone.frequency.value = good ? 880 : 220;
    tone.connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + (good ? 0.12 : 0.4));
    tone.onended = () => audio.close();
  } catch {
    // No sound is not a reason to stop checking people in.
  }
}

export function CheckInDesk({ money }: { money: MoneySettings }) {
  const input = useRef<HTMLInputElement>(null);
  const last = useRef({ value: "", at: 0 });
  const [value, setValue] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [held, setHeld] = useState(false);
  const [sound, setSound] = useState(false);
  const [pending, startTransition] = useTransition();

  const reset = useCallback(() => {
    setAnswer(null);
    setChoices([]);
    setError(null);
    setHeld(false);
    input.current?.focus();
  }, []);

  // Ready for the next person, unless someone is working on this result.
  useEffect(() => {
    if (held || choices.length || (!answer && !error)) return;
    const timer = setTimeout(reset, RESET_MS);
    return () => clearTimeout(timer);
  }, [answer, error, held, choices.length, reset]);

  // A scanner types wherever the cursor is, so keep it in the box.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.activeElement === document.body) input.current?.focus();
    }, 500);
    return () => clearInterval(timer);
  }, []);

  function send(fields: Record<string, string>) {
    const form = new FormData();
    for (const [key, field] of Object.entries(fields)) form.set(key, field);
    setError(null);
    setHeld(false);
    startTransition(async () => {
      const result = await checkInAction(form);
      if ("error" in result) {
        setAnswer(null);
        setChoices([]);
        setError(result.error ?? "Something went wrong");
        if (sound) beep(false);
        return;
      }
      if ("choices" in result && result.choices) {
        setAnswer(null);
        setChoices(result.choices);
        return;
      }
      setChoices([]);
      if (!("result" in result) || !result.result) return;
      setAnswer(result.result);
      if (sound) beep(result.result.tone !== "red");
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const typed = value.trim();
    setValue("");
    if (!typed) return;
    const now = Date.now();
    const again =
      typed === last.current.value && now - last.current.at < REPEAT_SCAN_MS;
    last.current = { value: typed, at: now };
    if (!again) send({ value: typed });
  }

  return (
    <div className="max-w-2xl space-y-4">
      <form onSubmit={submit} className="space-y-1">
        <Label htmlFor="scan">Scan a card, or type a name or phone</Label>
        <Input
          id="scan"
          ref={input}
          autoFocus
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="h-14 text-2xl"
        />
      </form>
      <label className="flex min-h-8 items-center gap-2 text-sm max-sm:min-h-11">
        <input
          type="checkbox"
          className="size-4 accent-ink"
          checked={sound}
          onChange={(event) => setSound(event.target.checked)}
        />
        Sound
      </label>

      <div
        role="status"
        aria-busy={pending}
        onFocus={() => setHeld(true)}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        <FormError>{error}</FormError>
        {choices.length ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {choices.map((choice) => (
              <li key={choice.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 px-4 text-start hover:bg-neutral-tint"
                  onClick={() => send({ memberId: String(choice.id) })}
                >
                  <span className="font-medium">{choice.name}</span>
                  <span className="text-sm text-subtle">{choice.phone}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {answer ? (
          <div className={cn("rounded-xl p-6", tones[answer.tone][0])}>
            <p className="flex items-center gap-3 font-heading text-4xl font-bold">
              <FaIcon icon={tones[answer.tone][1]} />
              {answer.title}
            </p>
            <p className="mt-2 text-2xl font-semibold text-ink">
              <Link href={`/members/${answer.memberId}`} prefetch={false}>
                {answer.name}
              </Link>
            </p>
            {answer.notes.map((note) => (
              <p key={note} className="mt-1 text-lg font-medium">
                {note}
              </p>
            ))}
            {answer.tone === "red" || answer.renew ? (
              <div className="mt-4 flex flex-wrap items-end gap-3">
                {answer.renew ? (
                  <RenewDialog
                    {...answer.renew}
                    memberName={answer.name}
                    money={money}
                  />
                ) : null}
                {answer.tone === "red" ? (
                  <Override
                    onSubmit={(reason) =>
                      send({ memberId: String(answer.memberId), reason })
                    }
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Override({ onSubmit }: { onSubmit: (reason: string) => void }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(String(new FormData(event.currentTarget).get("reason")));
      }}
      className="flex flex-wrap items-end gap-2 text-ink"
    >
      <div className="space-y-1">
        <Label htmlFor="reason">Reason to let in anyway</Label>
        <Input id="reason" name="reason" required maxLength={200} />
      </div>
      <Button type="submit" variant="secondary">
        Let in
      </Button>
    </form>
  );
}

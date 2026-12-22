"use client";

import { useSyncExternalStore } from "react";
import { faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";

type Toast = { id: number; message: string };

const empty: Toast[] = [];
let toasts = empty;
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  listeners.forEach((listener) => listener());
}

/** Say that something was saved. Errors belong beside their form instead. */
export function toast(message: string) {
  const id = nextId++;
  set([...toasts, { id, message }]);
  window.setTimeout(() => set(toasts.filter((t) => t.id !== id)), 4000);
}

export function Toaster() {
  const shown = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => empty,
  );
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-20 z-[60] flex flex-col items-end gap-2 md:bottom-4"
    >
      {shown.map((t) => (
        <p
          key={t.id}
          className="sc-fade-in flex items-center gap-2 rounded-lg bg-ink px-4 py-3 text-sm font-medium text-surface shadow-lg"
        >
          <FaIcon icon={faCircleCheck} className="size-4 text-brand" />
          {t.message}
        </p>
      ))}
    </div>
  );
}

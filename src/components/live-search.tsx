"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";

/** Searches as you type, 250 ms after the last key. */
export function LiveSearch({
  term,
  keep = {},
  pathname = "/members",
  label = "Search members by name, phone or email",
  placeholder = "Search name, phone, email…",
}: {
  term: string;
  /** Other query values to carry along. */
  keep?: Record<string, string | undefined>;
  pathname?: string;
  label?: string;
  placeholder?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>(undefined);

  // Follow the address, for example after a search from the top bar.
  useEffect(() => {
    const field = input.current;
    if (field && document.activeElement !== field) field.value = term;
  }, [term]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function search(value: string) {
    const query = new URLSearchParams();
    if (value.trim()) query.set("q", value.trim());
    for (const [key, v] of Object.entries(keep)) if (v) query.set(key, v);
    startTransition(() => {
      router.replace(`${pathname}?${query}`, { scroll: false });
    });
  }

  return (
    <form
      role="search"
      className="w-full sm:max-w-sm"
      onSubmit={(event) => {
        event.preventDefault();
        window.clearTimeout(timer.current);
        search(input.current?.value ?? "");
      }}
    >
      <Input
        aria-busy={pending}
        autoComplete="off"
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        defaultValue={term}
        onChange={(event) => {
          const value = event.target.value;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => search(value), 250);
        }}
      />
      <p role="status" className="h-0 overflow-visible text-xs text-subtle">
        {pending ? "Searching…" : ""}
      </p>
    </form>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";

/** Searches as you type, 250 ms after the last key. */
export function MemberSearch({
  term,
  filter,
}: {
  term: string;
  filter: string;
}) {
  const router = useRouter();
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
    if (filter !== "all") query.set("filter", filter);
    router.replace(`/members?${query}`, { scroll: false });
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
        ref={input}
        type="search"
        aria-label="Search members by name, phone or email"
        placeholder="Search name, phone, email…"
        defaultValue={term}
        onChange={(event) => {
          const value = event.target.value;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => search(value), 250);
        }}
      />
    </form>
  );
}

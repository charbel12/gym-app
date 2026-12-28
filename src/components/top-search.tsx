"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Found = { id: number; name: string; phone: string | null };

/** Members as you type, from any page. Arrows choose, Enter opens. */
export function TopSearch() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const [term, setTerm] = useState("");
  const [result, setResult] = useState<{ term: string; rows: Found[] }>();
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const wanted = term.trim();
  // Never show the answer to an earlier word.
  const rows = result?.term === wanted ? result.rows : [];
  const shown = open && wanted !== "" && result?.term === wanted;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!wanted) return;
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/members/search?q=${encodeURIComponent(wanted)}`,
          { signal: abort.signal },
        );
        if (!response.ok) return;
        setResult({ term: wanted, rows: await response.json() });
        setActive(0);
      } catch {
        // Typing on cancels the request before this one answers.
      }
    }, 150);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [wanted]);

  function go(href: string) {
    setOpen(false);
    setTerm("");
    input.current?.blur();
    router.push(href);
  }

  return (
    <form
      role="search"
      className="relative min-w-0 flex-1 sm:max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = shown ? rows[active] : undefined;
        if (chosen) go(`/members/${chosen.id}`);
        else go(wanted ? `/members?q=${encodeURIComponent(wanted)}` : "/members");
      }}
    >
      <FaIcon
        icon={faMagnifyingGlass}
        className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-subtle"
      />
      <Input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={shown}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={
          shown && rows[active] ? `${list}-${rows[active].id}` : undefined
        }
        aria-label="Find a member (Ctrl or Command K)"
        aria-keyshortcuts="Control+K Meta+K"
        placeholder="Find a member…"
        autoComplete="off"
        className="ps-9"
        value={term}
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          setActive((i) => (i + step + rows.length) % (rows.length || 1));
        }}
      />
      {shown ? (
        <ul
          id={list}
          role="listbox"
          aria-label="Members"
          className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          {rows.length === 0 ? (
            <li className="px-3 py-2 text-sm text-subtle">No members match.</li>
          ) : (
            rows.map((row, i) => (
              <li
                key={row.id}
                id={`${list}-${row.id}`}
                role="option"
                aria-selected={i === active}
                // Before the input's blur closes the list.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(`/members/${row.id}`)}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center justify-between gap-3 px-3 text-sm max-sm:min-h-11",
                  i === active && "bg-brand-tint",
                )}
              >
                <span className="capitalize truncate font-medium">{row.name}</span>
                <span className="shrink-0 text-xs text-subtle tabular-nums">
                  {row.phone}
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </form>
  );
}

"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  faCartShopping,
  faMagnifyingGlass,
  faPlus,
  faUserPlus,
  faBoxesStacked,
} from "@fortawesome/free-solid-svg-icons";
import { CurrencySwitcher } from "@/components/currency-switcher";
import { FaIcon } from "@/components/fa-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

const ADD = [
  { href: "/members?add=1", label: "Member", icon: faUserPlus },
  { href: "/sell", label: "Sale", icon: faCartShopping },
  { href: "/inventory?add=1", label: "Product", icon: faBoxesStacked },
];

export function TopBar({ currency }: { currency: string }) {
  const router = useRouter();
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="print:hidden sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-surface px-4 py-2">
      <form
        role="search"
        className="relative min-w-0 flex-1 sm:max-w-md"
        onSubmit={(event) => {
          event.preventDefault();
          const term = search.current?.value.trim() ?? "";
          router.push(term ? `/members?q=${encodeURIComponent(term)}` : "/members");
        }}
      >
        <FaIcon
          icon={faMagnifyingGlass}
          className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-subtle"
        />
        <Input
          ref={search}
          type="search"
          aria-label="Find a member (Ctrl or Command K)"
          placeholder="Find a member…"
          aria-keyshortcuts="Control+K Meta+K"
          className="ps-9"
        />
      </form>
      <div className="ms-auto flex items-center gap-2">
        <CurrencySwitcher currency={currency} />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="secondary" />}>
            <FaIcon icon={faPlus} />
            <span className="max-sm:sr-only">Add</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            {ADD.map((item) => (
              <DropdownMenuItem
                key={item.href}
                className="min-h-10 max-sm:min-h-11"
                render={<Link href={item.href} prefetch={false} />}
              >
                <FaIcon icon={item.icon} className="size-4" />
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

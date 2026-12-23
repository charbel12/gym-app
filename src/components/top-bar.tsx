"use client";

import Link from "next/link";
import {
  faCartShopping,
  faPlus,
  faUserPlus,
  faBoxesStacked,
} from "@fortawesome/free-solid-svg-icons";
import { CurrencySwitcher } from "@/components/currency-switcher";
import { FaIcon } from "@/components/fa-icon";
import { TopSearch } from "@/components/top-search";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ADD = [
  { href: "/members?add=1", label: "Member", icon: faUserPlus },
  { href: "/sell", label: "Sale", icon: faCartShopping },
  { href: "/inventory?add=1", label: "Product", icon: faBoxesStacked },
];

export function TopBar({ currency }: { currency: string }) {
  return (
    <header className="print:hidden sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-surface px-4 py-2">
      <TopSearch />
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

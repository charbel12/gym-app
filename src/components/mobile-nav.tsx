"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { CurrencySwitcher } from "@/components/currency-switcher";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/members", label: "Members" },
  { href: "/plans", label: "Plans" },
  { href: "/inventory", label: "Inventory" },
  { href: "/sell", label: "Sell" },
  { href: "/revenue", label: "Revenue" },
];

export function MobileNav({
  gymName,
  coaches,
  currency,
  usdToLbpRate,
}: {
  gymName: string;
  coaches: string[];
  currency: string;
  usdToLbpRate: number;
}) {
  const pathname = usePathname();

  return (
    <div className="flex items-center justify-between border-b border-[var(--sc-border)] bg-[var(--sc-black)] px-3 py-2.5 text-white md:hidden">
      <span className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--sc-yellow)]">
        {gymName}
      </span>
      <Sheet>
        <SheetTrigger
          render={
            <Button
              size="icon"
              variant="ghost"
              className="size-8 text-white hover:bg-white/10"
            />
          }
        >
          <Menu className="size-4" />
        </SheetTrigger>
        <SheetContent side="left" className="bg-[var(--sc-black)] text-white">
          <SheetHeader>
            <SheetTitle className="text-left text-[var(--sc-yellow)]">
              {gymName}
            </SheetTitle>
          </SheetHeader>
          <nav className="mt-4 flex flex-col gap-0.5">
            {links.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "rounded px-2.5 py-2 text-sm font-medium text-[#b3b3b3]",
                    active && "bg-[#1a1a1a] text-[var(--sc-yellow)]",
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-6 space-y-4 border-t border-[#222] pt-3">
            <CurrencySwitcher currency={currency} usdToLbpRate={usdToLbpRate} />
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#777]">
                Coaches
              </p>
              <ul className="space-y-1 text-xs text-[#b3b3b3]">
                {coaches.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

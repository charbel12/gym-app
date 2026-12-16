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
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/members", label: "Members" },
  { href: "/plans", label: "Plans" },
  { href: "/inventory", label: "Inventory" },
  { href: "/sell", label: "Sell" },
  { href: "/revenue", label: "Revenue" },
];

export function MobileNav({ gymName }: { gymName: string }) {
  const pathname = usePathname();

  return (
    <div className="flex items-center justify-between border-b border-[var(--forge-border)] bg-[var(--forge-shell)] px-4 py-3 text-white md:hidden">
      <span className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--forge-lime)]">
        Forge
      </span>
      <Sheet>
        <SheetTrigger
          render={
            <Button
              size="icon"
              variant="ghost"
              className="text-white hover:bg-white/10"
            />
          }
        >
          <Menu className="size-5" />
        </SheetTrigger>
        <SheetContent side="left" className="bg-[var(--forge-shell)] text-white">
          <SheetHeader>
            <SheetTitle className="text-left text-[var(--forge-lime)]">
              {gymName}
            </SheetTitle>
          </SheetHeader>
          <nav className="mt-6 flex flex-col gap-1">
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
                    "rounded-lg px-3 py-2.5 text-sm font-medium text-[#A8B0A4]",
                    active && "bg-[#222822] text-[var(--forge-lime)]",
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  );
}

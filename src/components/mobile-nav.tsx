"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import {
  faBars,
  faBoxesStacked,
  faCartShopping,
  faCreditCard,
  faGaugeHigh,
  faGear,
  faRightFromBracket,
  faUsers,
  faWallet,
} from "@fortawesome/free-solid-svg-icons";
import { logoutAction } from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { NavLink } from "@/components/nav-link";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { CurrencySwitcher } from "@/components/currency-switcher";
import { ModeSwitch } from "@/components/mode-switch";
import { SyncStatus } from "@/components/sync-status";
import { cn } from "@/lib/utils";
import type { AppMode } from "@/data/context";
import type { SyncStatusView } from "@/data/sync";

const links = [
  { href: "/", label: "Dashboard", icon: faGaugeHigh },
  { href: "/members", label: "Members", icon: faUsers },
  { href: "/plans", label: "Plans", icon: faCreditCard },
  { href: "/inventory", label: "Inventory", icon: faBoxesStacked },
  { href: "/sell", label: "Sell", icon: faCartShopping },
  { href: "/revenue", label: "Revenue", icon: faWallet },
  { href: "/settings", label: "Settings", icon: faGear },
];

export function MobileNav({
  gymName,
  coaches,
  currency,
  usdToLbpRate,
  mode,
  canSwitchMode,
  syncStatus,
}: {
  gymName: string;
  coaches: string[];
  currency: string;
  usdToLbpRate: number;
  mode: AppMode;
  canSwitchMode: boolean;
  syncStatus: SyncStatusView;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  const sheetOpen = open && openedAt === pathname;

  return (
    <div className="flex items-center justify-between border-b border-[var(--sc-border)] bg-[var(--sc-black)] px-3 py-2.5 text-white md:hidden">
      <span className="font-[family-name:var(--font-display)] text-base font-bold text-[var(--sc-yellow)]">
        {gymName}
      </span>
      <Sheet
        open={sheetOpen}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setOpenedAt(pathname);
        }}
      >
        <SheetTrigger
          render={
            <Button
              size="icon"
              variant="ghost"
              className="size-8 text-white hover:bg-white/10"
            />
          }
        >
          <FaIcon icon={faBars} className="size-4" />
        </SheetTrigger>
        <SheetContent side="left" className="bg-[var(--sc-black)] px-3 text-white">
          <SheetHeader className="px-1">
            <SheetTitle className="text-left text-[var(--sc-yellow)]">
              {gymName}
            </SheetTitle>
          </SheetHeader>
          <nav className="mt-4 flex flex-col gap-0.5 px-1">
            {links.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(link.href);
              return (
                <NavLink
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "sc-pressable flex items-center gap-2 rounded px-2.5 py-2 text-sm font-medium text-[#b3b3b3] hover:bg-[#141414] hover:text-white",
                    active && "bg-[#1a1a1a] text-[var(--sc-yellow)]",
                  )}
                >
                  <FaIcon icon={link.icon} className="size-3.5" />
                  {link.label}
                </NavLink>
              );
            })}
          </nav>
          <div className="mt-6 space-y-4 border-t border-[#222] px-1 pt-3">
            <ModeSwitch mode={mode} locked={!canSwitchMode} />
            <SyncStatus status={syncStatus} compact />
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
            <form action={logoutAction}>
              <SubmitButton
                variant="ghost"
                pendingLabel="Signing out…"
                className="h-8 w-full justify-start gap-1.5 px-0 text-xs text-[#b3b3b3] hover:bg-transparent hover:text-white"
              >
                <FaIcon icon={faRightFromBracket} className="size-3" />
                Sign out
              </SubmitButton>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

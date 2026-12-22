"use client";

import { usePathname } from "next/navigation";
import {
  faBoxesStacked,
  faCartShopping,
  faCreditCard,
  faGaugeHigh,
  faGear,
  faRightFromBracket,
  faUsers,
  faWallet,
} from "@fortawesome/free-solid-svg-icons";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { NavLink } from "@/components/nav-link";
import { SubmitButton } from "@/components/submit-button";
import { CurrencySwitcher } from "@/components/currency-switcher";
import { ModeSwitch } from "@/components/mode-switch";
import { SyncStatus } from "@/components/sync-status";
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

export function AppSidebar({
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

  return (
    <aside className="flex h-full w-[200px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-[var(--sc-border)] bg-[var(--sc-black)] px-3 py-4 text-white">
      <div className="px-2">
        <div className="font-[family-name:var(--font-display)] text-lg font-bold leading-tight tracking-tight text-[var(--sc-yellow)]">
          {gymName}
        </div>
        <p className="mt-0.5 text-[10px] uppercase tracking-wider text-[#888]">
          {mode === "cloud" ? "Cloud" : "Local only"}
        </p>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5">
        {links.map(({ href, label, icon }) => {
          const active =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <NavLink
              key={href}
              href={href}
              className={cn(
                "sc-pressable flex items-center gap-2 rounded px-2.5 py-2 text-[13px] font-medium text-[#b3b3b3] hover:bg-[#141414] hover:text-white",
                active && "bg-[#1a1a1a] text-[var(--sc-yellow)]",
              )}
            >
              <FaIcon icon={icon} className="size-3.5" />
              {label}
            </NavLink>
          );
        })}
      </nav>
      <div className="space-y-3 border-t border-[#222] px-2 pt-3">
        <ModeSwitch mode={mode} locked={!canSwitchMode} />
        <SyncStatus status={syncStatus} compact />
        <CurrencySwitcher currency={currency} usdToLbpRate={usdToLbpRate} />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#777]">
            Coaches
          </p>
          <ul className="mt-1 space-y-1 text-[11px] text-[#b3b3b3]">
            {coaches.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
        <form action={logoutAction}>
          <SubmitButton
            variant="ghost"
            pendingLabel="Signing out…"
            className="h-7 w-full justify-start gap-1.5 px-0 text-[11px] text-[#777] hover:bg-transparent hover:text-white"
          >
            <FaIcon icon={faRightFromBracket} className="size-3" />
            Sign out
          </SubmitButton>
        </form>
      </div>
    </aside>
  );
}

"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { faEllipsis } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { NavLink } from "@/components/nav-link";
import { NavList } from "@/components/nav-list";
import { NAV_GROUPS, isActivePath } from "@/components/nav-items";
import { SidebarFooter } from "@/components/sidebar-footer";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { SyncStatusView } from "@/data/sync";
import { cn } from "@/lib/utils";

const tab =
  "flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium";

/** Phone navigation: the front desk pages, and everything else under "More". */
export function MobileNav({
  gymName,
  user,
  syncStatus,
}: {
  gymName: string;
  user: string;
  syncStatus: SyncStatusView;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Five tabs fit: the four busiest pages and "More".
  const main = NAV_GROUPS[0].links.slice(0, 4);
  const inMore = !main.some((link) => isActivePath(pathname, link.href));

  return (
    <div className="on-dark print:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-ink pb-[env(safe-area-inset-bottom)] text-side-text md:hidden">
      {main.map(({ href, label, icon }) => {
        const active = isActivePath(pathname, href);
        return (
          <NavLink
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(tab, active && "sc-gold bg-brand text-ink")}
          >
            <FaIcon icon={icon} className="size-4" />
            {label}
          </NavLink>
        );
      })}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          className={cn(tab, inMore && "sc-gold bg-brand text-ink")}
        >
          <FaIcon icon={faEllipsis} className="size-4" />
          More
        </SheetTrigger>
        <SheetContent
          side="bottom"
          className="on-dark max-h-[85dvh] overflow-y-auto bg-ink px-2 pb-4 text-surface [&_[data-slot=sheet-close]]:text-surface"
        >
          <SheetHeader className="px-3">
            <SheetTitle className="text-start text-brand">{gymName}</SheetTitle>
          </SheetHeader>
          <NavList onNavigate={() => setOpen(false)} />
          <SidebarFooter user={user} syncStatus={syncStatus} />
        </SheetContent>
      </Sheet>
    </div>
  );
}

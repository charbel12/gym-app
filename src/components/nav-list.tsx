"use client";

import { usePathname } from "next/navigation";
import { FaIcon } from "@/components/fa-icon";
import { NavLink } from "@/components/nav-link";
import { NAV_GROUPS, isActivePath } from "@/components/nav-items";
import { cn } from "@/lib/utils";

/** The grouped links, shared by the sidebar and the phone's "More" sheet. */
export function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="px-3 text-xs font-semibold text-side-muted">
            {group.label}
          </p>
          {group.links.map(({ href, label, icon }) => {
            const active = isActivePath(pathname, href);
            return (
              <NavLink
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "sc-pressable flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium max-sm:min-h-11",
                  active
                    ? "sc-gold bg-brand text-ink"
                    : "text-side-text hover:bg-side-raised hover:text-surface",
                )}
              >
                <FaIcon icon={icon} className="size-4" />
                {label}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

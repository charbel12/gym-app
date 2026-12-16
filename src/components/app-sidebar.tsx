"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  CreditCard,
  LayoutDashboard,
  ShoppingCart,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/lib/actions";
import { Button } from "@/components/ui/button";

const links = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/members", label: "Members", icon: Users },
  { href: "/plans", label: "Plans", icon: CreditCard },
  { href: "/inventory", label: "Inventory", icon: Boxes },
  { href: "/sell", label: "Sell", icon: ShoppingCart },
  { href: "/revenue", label: "Revenue", icon: Wallet },
];

export function AppSidebar({ gymName }: { gymName: string }) {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-[240px] shrink-0 flex-col gap-8 bg-[var(--forge-shell)] px-4 py-7 text-[#E8EDE4]">
      <div className="px-2 font-[family-name:var(--font-display)] text-[28px] font-bold tracking-tight text-[var(--forge-lime)]">
        Forge
      </div>
      <nav className="flex flex-1 flex-col gap-1">
        {links.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-[#A8B0A4] transition-colors duration-150 hover:text-white",
                active && "bg-[#222822] text-[var(--forge-lime)]",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-3 px-2">
        <p className="text-xs text-[#7A8476]">{gymName} · Admin</p>
        <form action={logoutAction}>
          <Button
            type="submit"
            variant="ghost"
            className="h-8 w-full justify-start px-0 text-xs text-[#7A8476] hover:bg-transparent hover:text-white"
          >
            Sign out
          </Button>
        </form>
      </div>
    </aside>
  );
}

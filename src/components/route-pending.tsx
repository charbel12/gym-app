"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";

function isModifiedClick(event: MouseEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function RoutePendingInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [pendingFrom, setPendingFrom] = useState<string | null>(null);
  const pending = pendingFrom === routeKey;

  useEffect(() => {
    const start = () => {
      setPendingFrom(routeKey);
      window.setTimeout(() => {
        setPendingFrom((current) => (current === routeKey ? null : current));
      }, 8000);
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || isModifiedClick(event)) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("http") ||
        href.startsWith("#") ||
        href.startsWith("mailto:")
      ) {
        return;
      }
      const next = new URL(href, window.location.origin);
      if (next.origin !== window.location.origin) return;
      if (
        next.pathname === window.location.pathname &&
        next.search === window.location.search
      ) {
        return;
      }
      start();
    };

    const onSubmit = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (!form || form.tagName !== "FORM") return;
      const method = (form.getAttribute("method") || "get").toLowerCase();
      if (method !== "get") return;
      start();
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [routeKey]);

  return (
    <div className="relative min-h-[12rem]">
      <div
        className={
          pending
            ? "pointer-events-none opacity-40 transition-opacity duration-150"
            : "transition-opacity duration-150"
        }
        aria-hidden={pending || undefined}
      >
        {children}
      </div>
      {pending ? (
        <div className="sc-pending-overlay absolute inset-0 z-10 bg-white/80">
          <PageSkeleton />
        </div>
      ) : null}
    </div>
  );
}

export function RoutePending({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={children}>
      <RoutePendingInner>{children}</RoutePendingInner>
    </Suspense>
  );
}

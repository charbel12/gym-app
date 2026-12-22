"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function NavProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [pendingFrom, setPendingFrom] = useState<string | null>(null);
  const active = pendingFrom === routeKey;

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("http") || href.startsWith("#")) return;
      const next = new URL(href, window.location.origin);
      if (
        next.pathname === window.location.pathname &&
        next.search === window.location.search
      ) {
        return;
      }
      setPendingFrom(routeKey);
      window.setTimeout(() => {
        setPendingFrom((current) => (current === routeKey ? null : current));
      }, 8000);
    };

    const onSubmit = (event: Event) => {
      // Only a GET form navigates; saving forms stay on the page. React marks
      // forms with a function action with a `javascript:` URL.
      const form = event.target as HTMLFormElement;
      const method = (form.getAttribute("method") || "get").toLowerCase();
      const action = form.getAttribute("action") || "";
      // A form handled in the page has already cancelled the navigation.
      if (event.defaultPrevented) return;
      if (method !== "get" || action.startsWith("javascript:")) return;
      setPendingFrom(routeKey);
      window.setTimeout(() => {
        setPendingFrom((current) => (current === routeKey ? null : current));
      }, 8000);
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
    };
  }, [routeKey]);

  if (!active) return null;

  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="sc-delayed pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
    >
      <div className="sc-nav-bar h-full w-1/3 bg-brand" />
    </div>
  );
}

export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <NavProgressInner />
    </Suspense>
  );
}

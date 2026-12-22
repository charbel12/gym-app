"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { setSyncStatus } from "@/components/sync-store";
import type { DeskSyncResult, SyncStatusView } from "@/data/sync";

const INTERVAL_MS = 60_000;

/** Reloading the page data now could close a dialog or disturb typed input. */
function isUserBusy() {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
    return true;
  }
  return Array.from(
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "form input:not([type=hidden]), form textarea",
    ),
  ).some((field) => field.value !== field.defaultValue);
}

export function DeskSync({ status }: { status: SyncStatusView }) {
  const router = useRouter();
  const revision = useRef<number | null>(null);
  const stale = useRef(false);

  const run = useCallback(async () => {
    try {
      const res = await fetch("/api/desk/sync", { method: "POST" });
      if (!res.ok) return;
      const result = (await res.json()) as DeskSyncResult;
      setSyncStatus(result.status);
      if (
        result.pulled > 0 ||
        (revision.current !== null && result.revision !== revision.current)
      ) {
        stale.current = true;
      }
      revision.current = result.revision;
      if (stale.current && !isUserBusy()) {
        stale.current = false;
        router.refresh();
      }
    } catch {
      // The app's own server is unreachable; the next tick tries again.
    }
  }, [router]);

  useEffect(() => {
    void run();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void run();
    }, INTERVAL_MS);
    window.addEventListener("online", run);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", run);
    };
  }, [run]);

  // A new server render carries newer status, for example right after a write.
  useEffect(() => {
    setSyncStatus(status);
    if (!status.pendingCount || status.state !== "pending") return;
    const retry = window.setTimeout(run, 1500);
    return () => window.clearTimeout(retry);
  }, [status, run]);

  return null;
}

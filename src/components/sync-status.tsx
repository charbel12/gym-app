"use client";

import { syncNowAction } from "@/lib/actions";
import type { SyncStatusView } from "@/data/sync";
import { SubmitButton } from "@/components/submit-button";
import { useSyncStatus } from "@/components/sync-store";

const LABELS: Record<SyncStatusView["state"], string> = {
  local: "Local",
  synced: "Synced",
  pending: "Pending",
  error: "Sync error",
  offline: "Offline",
  idle: "Not synced",
};

export function SyncStatus({
  status: fromServer,
  compact = false,
}: {
  status: SyncStatusView;
  compact?: boolean;
}) {
  const status = useSyncStatus(fromServer);
  if (status.mode === "local") return null;

  const tone =
    status.state === "synced"
      ? "text-emerald-300"
      : status.state === "pending" || status.state === "idle"
        ? "text-[var(--sc-yellow)]"
        : "text-red-300";

  return (
    <div className={compact ? "space-y-1" : "space-y-2"}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#777]">
        Cloud sync
      </p>
      <p className={`text-[11px] font-semibold ${tone}`}>
        {LABELS[status.state]}
        {status.pendingCount ? ` · ${status.pendingCount} queued` : ""}
      </p>
      {!compact ? (
        <p className="text-[11px] leading-snug text-[#b3b3b3]">{status.message}</p>
      ) : (
        <p className="text-[10px] leading-snug text-[#888]">{status.message}</p>
      )}
      {status.lastSyncAt ? (
        <p className="text-[10px] text-[#888]">Last sync {status.lastSyncAt}</p>
      ) : status.mode === "cloud" && status.state !== "synced" ? (
        <p className="text-[10px] text-[#888]">No successful sync yet.</p>
      ) : null}
      {status.lastError ? (
        <p className="text-[11px] text-red-300">{status.lastError}</p>
      ) : null}
      {status.fallback ? (
        <p className="text-[10px] text-[#888]">
          Mock hosted DB — set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for a real
          cloud database.
        </p>
      ) : null}
      <form action={syncNowAction}>
        <SubmitButton
          variant="ghost"
          pendingLabel="Syncing…"
          className="h-7 w-full justify-start px-0 text-[11px] text-[#b3b3b3] hover:bg-transparent hover:text-white"
        >
          Sync now
        </SubmitButton>
      </form>
    </div>
  );
}

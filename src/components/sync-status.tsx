"use client";

import { syncNowAction } from "@/lib/actions";
import type { SyncStatusView } from "@/data/sync";
import { SubmitButton } from "@/components/submit-button";
import { useSyncStatus } from "@/components/sync-store";
import { cn } from "@/lib/utils";

const LABELS: Record<SyncStatusView["state"], string> = {
  local: "Local",
  synced: "Synced",
  pending: "Pending",
  error: "Sync error",
  offline: "Offline",
  idle: "Not synced",
};

/** The small indicator in the sidebar. Details are in Settings. */
export function SyncStatus({ status: fromServer }: { status: SyncStatusView }) {
  const status = useSyncStatus(fromServer);
  if (status.mode === "local") return null;

  const dot =
    status.state === "synced"
      ? "bg-success-tint"
      : status.state === "pending" || status.state === "idle"
        ? "bg-brand"
        : "bg-danger-tint";

  return (
    <div className="flex items-center justify-between gap-2 px-3">
      <p
        role="status"
        title={status.message}
        className="flex items-center gap-2 text-xs font-semibold text-side-text"
      >
        <span className={cn("size-2 rounded-full", dot)} />
        {LABELS[status.state]}
        {status.pendingCount ? ` · ${status.pendingCount}` : ""}
      </p>
      <form action={syncNowAction}>
        <SubmitButton
          variant="ghost"
          size="sm"
          pendingLabel="Syncing…"
          className="text-side-text hover:bg-side-raised hover:text-surface"
        >
          Sync now
        </SubmitButton>
      </form>
    </div>
  );
}

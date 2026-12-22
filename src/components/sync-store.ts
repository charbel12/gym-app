"use client";

import { useSyncExternalStore } from "react";
import type { SyncStatusView } from "@/data/sync";

/** Latest sync status known to this tab, so background runs update the sidebar. */
let latest: SyncStatusView | null = null;
const listeners = new Set<() => void>();

export function setSyncStatus(status: SyncStatusView) {
  latest = status;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSyncStatus(fromServer: SyncStatusView) {
  return useSyncExternalStore(
    subscribe,
    () => latest ?? fromServer,
    () => fromServer,
  );
}

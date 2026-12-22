import { faRightFromBracket } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
import { SyncStatus } from "@/components/sync-status";
import { logoutAction } from "@/lib/actions";
import type { SyncStatusView } from "@/data/sync";

export function SidebarFooter({
  user,
  syncStatus,
}: {
  user: string;
  syncStatus: SyncStatusView;
}) {
  return (
    <div className="space-y-3 border-t border-side-line pt-3">
      <SyncStatus status={syncStatus} />
      <p className="truncate px-3 text-xs text-side-muted" title={user}>
        {user}
      </p>
      <form action={logoutAction}>
        <SubmitButton
          variant="ghost"
          pendingLabel="Signing out…"
          className="w-full justify-start px-3 text-side-text hover:bg-side-raised hover:text-surface"
        >
          <FaIcon icon={faRightFromBracket} className="size-4" />
          Sign out
        </SubmitButton>
      </form>
    </div>
  );
}

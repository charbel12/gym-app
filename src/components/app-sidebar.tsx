import { Brand } from "@/components/brand";
import { NavList } from "@/components/nav-list";
import { SidebarFooter } from "@/components/sidebar-footer";
import type { SyncStatusView } from "@/data/sync";

export function AppSidebar({
  gymName,
  user,
  syncStatus,
}: {
  gymName: string;
  user: string;
  syncStatus: SyncStatusView;
}) {
  return (
    <aside className="print:hidden on-dark flex h-full w-52 shrink-0 flex-col gap-4 overflow-y-auto sc-graphite bg-ink px-2 py-4 text-surface">
      <Brand gymName={gymName} />
      <div className="flex-1">
        <NavList />
      </div>
      <SidebarFooter user={user} syncStatus={syncStatus} />
    </aside>
  );
}

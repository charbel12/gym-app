import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { DeskSync } from "@/components/desk-sync";
import { getAppMode } from "@/data/context";
import { getSyncStatus } from "@/data/sync";
import { isHostedProcess } from "@/data/context";
import { isAuthenticated } from "@/lib/auth";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { ensureSeeded, getSettings } from "@/lib/queries";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await cookies();
  if (!(await isAuthenticated())) {
    redirect("/login");
  }
  await ensureSeeded();
  const settings = await getSettings();
  const mode = await getAppMode();
  // Local state only: the network is never on the path of a page render.
  const syncStatus = await getSyncStatus();
  const coaches = settings.coaches
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  const hosted = isHostedProcess();
  const actor = await getActor();
  const canSwitchMode = Boolean(actor && isOwnerRole(actor.role)) && !hosted;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div className="hidden md:block">
        <div className="sticky top-0 h-screen">
          <AppSidebar
            gymName={settings.gymName}
            coaches={coaches}
            currency={settings.currency}
            usdToLbpRate={settings.usdToLbpRate}
            mode={mode}
            canSwitchMode={canSwitchMode}
            syncStatus={syncStatus}
          />
        </div>
      </div>
      {mode === "cloud" && !hosted ? <DeskSync status={syncStatus} /> : null}
      <MobileNav
        gymName={settings.gymName}
        coaches={coaches}
        currency={settings.currency}
        usdToLbpRate={settings.usdToLbpRate}
        mode={mode}
        canSwitchMode={canSwitchMode}
        syncStatus={syncStatus}
      />
      <main className="min-w-0 flex-1 overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5">
        {children}
      </main>
    </div>
  );
}

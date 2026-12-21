import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { RoutePending } from "@/components/route-pending";
import { getAppMode } from "@/data/context";
import { maybeSyncOnRequest } from "@/data/sync";
import { isHostedProcess } from "@/data/context";
import { getCloudSession, isAuthenticated } from "@/lib/auth";
import { signCloudSession } from "@/lib/auth";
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
  const session = await getCloudSession();
  const token = session
    ? signCloudSession({
        userId: session.userId,
        gymId: session.gymId,
        email: session.email,
        role: session.role,
      })
    : null;
  const syncStatus = await maybeSyncOnRequest(token);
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
        <RoutePending>{children}</RoutePending>
      </main>
    </div>
  );
}

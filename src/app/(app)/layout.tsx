import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { AppSidebar } from "@/components/app-sidebar";
import { DeskSync } from "@/components/desk-sync";
import { MobileNav } from "@/components/mobile-nav";
import { Toaster } from "@/components/toast";
import { TopBar } from "@/components/top-bar";
import { dailyBackup } from "@/data/backup";
import { getAppMode, isHostedProcess } from "@/data/context";
import { getSyncStatus } from "@/data/sync";
import { isAuthenticated } from "@/lib/auth";
import { getActor } from "@/lib/permissions";
import { getSettings, getToday } from "@/lib/queries";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await cookies();
  if (!(await isAuthenticated())) {
    redirect("/login");
  }
  const settings = await getSettings();
  const mode = await getAppMode();
  // Local state only: the network is never on the path of a page render.
  const syncStatus = await getSyncStatus();
  const hosted = isHostedProcess();
  const actor = await getActor();
  const user = actor?.session?.email ?? "Local admin";
  if (!hosted) {
    const today = await getToday();
    after(() =>
      dailyBackup(today).catch((error) =>
        console.error("Daily backup failed:", error),
      ),
    );
  }

  return (
    <div className="flex min-h-screen">
      <div className="hidden md:block print:hidden">
        <div className="sticky top-0 h-screen">
          <AppSidebar
            gymName={settings.gymName}
            user={user}
            syncStatus={syncStatus}
          />
        </div>
      </div>
      {mode === "cloud" && !hosted ? <DeskSync status={syncStatus} /> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar currency={settings.currency} />
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 pb-20 sm:px-6 md:pb-6">
          {children}
        </main>
      </div>
      <MobileNav
        gymName={settings.gymName}
        user={user}
        syncStatus={syncStatus}
      />
      <Toaster />
    </div>
  );
}

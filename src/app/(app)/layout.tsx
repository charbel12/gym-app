import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { isAuthenticated } from "@/lib/auth";
import { ensureSeeded, getSettings } from "@/lib/queries";

/** Admin console is fully request-dynamic (SQLite + session). */
export const instant = false;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();
  if (!(await isAuthenticated())) {
    redirect("/login");
  }
  ensureSeeded();
  const settings = getSettings();
  const coaches = settings.coaches
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div className="hidden md:block">
        <div className="sticky top-0 h-screen">
          <AppSidebar
            gymName={settings.gymName}
            coaches={coaches}
            currency={settings.currency}
            usdToLbpRate={settings.usdToLbpRate}
          />
        </div>
      </div>
      <MobileNav
        gymName={settings.gymName}
        coaches={coaches}
        currency={settings.currency}
        usdToLbpRate={settings.usdToLbpRate}
      />
      <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-5">{children}</main>
    </div>
  );
}

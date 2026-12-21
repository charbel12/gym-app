import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { faRightToBracket } from "@fortawesome/free-solid-svg-icons";
import { loginAction } from "@/lib/actions";
import { isAuthenticated } from "@/lib/auth";
import { getAppMode } from "@/data/context";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";
import { isHostedProcess } from "@/data/context";
import { ensureSeeded } from "@/lib/queries";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await cookies();
  await ensureSeeded();
  if (await isAuthenticated()) redirect("/");
  const params = await searchParams;
  const mode = await getAppMode();
  const cloud = mode === "cloud";
  const fallback = cloud && !hasTursoSecrets() && !process.env.SPRING_CLUB_CLOUD_URL;

  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <form
        action={loginAction}
        className="sc-page-enter w-full max-w-sm space-y-5 border border-[var(--sc-border)] bg-white p-6"
      >
        <div>
          <p className="font-[family-name:var(--font-display)] text-2xl font-bold text-[var(--sc-black)]">
            Spring Club
          </p>
          <div className="mt-1 h-1 w-12 bg-[var(--sc-yellow)]" />
          <p className="mt-3 text-sm text-[var(--sc-subtle)]">
            {cloud
              ? "Cloud console — sign in with your gym account."
              : "Admin console — memberships, stock, and revenue."}
          </p>
        </div>
        {cloud ? (
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              required
              autoFocus
              className="h-9"
              placeholder="owner@springclub.local"
            />
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              className="h-9"
            />
            <p className="text-xs text-[var(--sc-subtle)]">
              Default owner: <code>owner@springclub.local</code> /{" "}
              <code>forge-admin</code>
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="password">Admin password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              autoFocus
              className="h-9"
              placeholder="forge-admin"
            />
            <p className="text-xs text-[var(--sc-subtle)]">
              Default: <code>forge-admin</code>
            </p>
          </div>
        )}
        {fallback ? (
          <p className="text-xs text-[var(--sc-subtle)]">
            Cloud fallback is active ({getHostedKind()} hosted DB) because Turso
            secrets are not set. The app still runs
            {isHostedProcess() ? " on this host" : " on this PC"}.
          </p>
        ) : null}
        {params.error ? (
          <p className="sc-fade-in text-sm text-red-600">{params.error}</p>
        ) : null}
        <SubmitButton
          pendingLabel="Signing in…"
          className="h-9 w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
        >
          <FaIcon icon={faRightToBracket} />
          Enter console
        </SubmitButton>
      </form>
    </div>
  );
}

import Image from "next/image";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { faRightToBracket } from "@fortawesome/free-solid-svg-icons";
import { loginAction } from "@/lib/actions";
import { isAuthenticated } from "@/lib/auth";
import { getSetupKind } from "@/lib/setup";
import { getAppMode } from "@/data/context";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";
import { isHostedProcess } from "@/data/context";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
import { getSettings } from "@/lib/queries";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await cookies();
  if (await getSetupKind()) redirect("/setup");
  if (await isAuthenticated()) redirect("/");
  const params = await searchParams;
  const mode = await getAppMode();
  const cloud = mode === "cloud";
  const { gymName } = await getSettings();
  const fallback = cloud && !hasTursoSecrets() && !process.env.SPRING_CLUB_CLOUD_URL;

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <form
        action={loginAction}
        className="sc-page-enter w-full max-w-sm space-y-5 border border-line rounded-lg bg-surface p-6"
      >
        <div>
          <Image
            src="/logo.png"
            alt=""
            width={660}
            height={570}
            unoptimized
            priority
            className="mx-auto mb-3 h-auto w-48"
          />
          <p className="font-heading text-2xl font-bold text-ink">
            {gymName}
          </p>
          <div className="sc-stripe mt-1 h-1 w-20 rounded-full" />
          <p className="mt-3 text-sm text-subtle">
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
              placeholder="you@example.com"
            />
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="password">Admin password</Label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              required
              autoFocus
            />
          </div>
        )}
        {fallback ? (
          <p className="text-xs text-subtle">
            Cloud fallback is active ({getHostedKind()} hosted DB) because Turso
            secrets are not set. The app still runs
            {isHostedProcess() ? " on this host" : " on this PC"}.
          </p>
        ) : null}
        {params.error ? (
          <p role="alert" className="sc-fade-in text-sm text-danger">{params.error}</p>
        ) : null}
        <SubmitButton
          pendingLabel="Signing in…"
          className="w-full"
        >
          <FaIcon icon={faRightToBracket} />
          Enter console
        </SubmitButton>
      </form>
    </div>
  );
}

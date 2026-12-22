import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { faRightToBracket } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setupAction } from "@/lib/actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { getSetupKind } from "@/lib/setup";

export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await cookies();
  const kind = await getSetupKind();
  if (!kind) redirect("/login");
  const { error } = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <form
        action={setupAction}
        className="sc-page-enter w-full max-w-sm space-y-4 border border-[var(--sc-border)] bg-white p-6"
      >
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-[var(--sc-black)]">
            Choose a password
          </h1>
          <p className="mt-2 text-sm text-[var(--sc-subtle)]">
            {kind === "local"
              ? "This password protects the gym’s data on this PC."
              : "Create the owner account for this gym."}{" "}
            Use at least {MIN_PASSWORD_LENGTH} characters and keep it somewhere
            safe.
          </p>
        </div>
        {kind === "cloud-owner" ? (
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" required className="h-9" />
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            className="h-9"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">Repeat the password</Label>
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            className="h-9"
          />
        </div>
        {error ? <p className="sc-fade-in text-sm text-red-600">{error}</p> : null}
        <SubmitButton
          pendingLabel="Saving…"
          className="h-9 w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
        >
          <FaIcon icon={faRightToBracket} />
          Save and enter
        </SubmitButton>
      </form>
    </div>
  );
}

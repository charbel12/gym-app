import Image from "next/image";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { faRightToBracket } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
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
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <form
        action={setupAction}
        className="sc-page-enter w-full max-w-sm space-y-4 border border-line rounded-lg bg-surface p-6"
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
          <h1 className="font-heading text-2xl font-bold text-ink">
            Choose a password
          </h1>
          <p className="mt-2 text-sm text-subtle">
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
            <Input id="email" name="email" type="email" required />
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">Repeat the password</Label>
          <PasswordInput
            id="confirm"
            name="confirm"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
          />
        </div>
        {error ? <p role="alert" className="sc-fade-in text-sm text-danger">{error}</p> : null}
        <SubmitButton
          pendingLabel="Saving…"
          className="w-full"
        >
          <FaIcon icon={faRightToBracket} />
          Save and enter
        </SubmitButton>
      </form>
    </div>
  );
}

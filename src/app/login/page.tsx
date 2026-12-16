import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { faRightToBracket } from "@fortawesome/free-solid-svg-icons";
import { loginAction } from "@/lib/actions";
import { isAuthenticated } from "@/lib/auth";
import { FaIcon } from "@/components/fa-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await cookies();
  if (await isAuthenticated()) redirect("/");
  const params = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <form
        action={loginAction}
        className="w-full max-w-sm space-y-5 border border-[var(--sc-border)] bg-white p-6"
      >
        <div>
          <p className="font-[family-name:var(--font-display)] text-2xl font-bold text-[var(--sc-black)]">
            Spring Club
          </p>
          <div className="mt-1 h-1 w-12 bg-[var(--sc-yellow)]" />
          <p className="mt-3 text-sm text-[var(--sc-subtle)]">
            Admin console — memberships, stock, and revenue.
          </p>
        </div>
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
        {params.error ? (
          <p className="text-sm text-red-600">{params.error}</p>
        ) : null}
        <Button
          type="submit"
          className="h-9 w-full bg-[var(--sc-yellow)] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
        >
          <FaIcon icon={faRightToBracket} />
          Enter console
        </Button>
      </form>
    </div>
  );
}

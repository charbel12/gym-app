import { connection } from "next/server";
import { redirect } from "next/navigation";
import { loginAction } from "@/lib/actions";
import { isAuthenticated } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await connection();
  if (await isAuthenticated()) redirect("/");
  const params = await searchParams;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--forge-shell)] px-4">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          background:
            "radial-gradient(ellipse 60% 40% at 20% 20%, #b8f53a33, transparent), radial-gradient(ellipse 50% 50% at 80% 80%, #3a6ea533, transparent)",
        }}
      />
      <form
        action={loginAction}
        className="relative w-full max-w-sm space-y-6 rounded-[10px] border border-white/10 bg-[#171b18] p-8 shadow-none"
      >
        <div>
          <p className="font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--forge-lime)]">
            Forge
          </p>
          <p className="mt-2 text-sm text-[#A8B0A4]">
            Sign in to manage memberships, stock, and revenue.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password" className="text-[#E8EDE4]">
            Admin password
          </Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoFocus
            className="h-10 border-white/15 bg-[#0f1210] text-white"
            placeholder="forge-admin"
          />
          <p className="text-xs text-[#7A8476]">
            Default: <code className="text-[#A8B0A4]">forge-admin</code>
          </p>
        </div>
        {params.error ? (
          <p className="text-sm text-red-400">{params.error}</p>
        ) : null}
        <Button
          type="submit"
          className="h-10 w-full bg-[var(--forge-lime)] font-semibold text-[var(--forge-shell)] hover:bg-[#c8ff5a]"
        >
          Enter console
        </Button>
      </form>
    </div>
  );
}

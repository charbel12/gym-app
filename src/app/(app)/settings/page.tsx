import { PageHeader } from "@/components/page-header";
import { ModeSwitch } from "@/components/mode-switch";
import { SyncStatus } from "@/components/sync-status";
import {
  AddDeskUserForm,
  ChangePasswordForm,
  ResetDeskPasswordForm,
} from "@/components/settings/account-forms";
import { getAppMode } from "@/data/context";
import { getSyncStatus } from "@/data/sync";
import { isHostedProcess } from "@/data/context";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { ensureSeeded, getSettings, listUsers } from "@/lib/queries";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await ensureSeeded();
  const settings = await getSettings();
  const mode = await getAppMode();
  const status = await getSyncStatus();
  const actor = await getActor();
  const session = actor?.session ?? null;
  const hosted = isHostedProcess();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const params = await searchParams;
  const users = mode === "cloud" && owner ? await listUsers() : [];

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Choose local-only storage or cloud sync. The same screens are used in both modes."
      />

      {params.error ? (
        <p className="mb-4 text-sm text-red-600">{params.error}</p>
      ) : null}

      <section className="mb-4 grid gap-4 lg:grid-cols-2">
        <div className="border border-[var(--sc-border)] bg-white p-5">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">
            Gym
          </h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-[var(--sc-subtle)]">Name</dt>
              <dd>{settings.gymName}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--sc-subtle)]">Gym id</dt>
              <dd>{settings.gymId}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--sc-subtle)]">Mode</dt>
              <dd>{mode === "cloud" ? "Cloud" : "Local only"}</dd>
            </div>
            {session ? (
              <div>
                <dt className="text-xs text-[var(--sc-subtle)]">Signed in</dt>
                <dd>
                  {session.email} · {session.role}
                </dd>
              </div>
            ) : (
              <div>
                <dt className="text-xs text-[var(--sc-subtle)]">Signed in</dt>
                <dd>Local admin</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="border border-[var(--sc-border)] bg-white p-5">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-lg font-semibold">
            Storage mode
          </h2>
          <div className="rounded bg-[var(--sc-black)] p-3">
            <ModeSwitch mode={mode} locked={hosted || !owner} />
          </div>
          <p className="mt-3 text-sm text-[var(--sc-subtle)]">
            Local only keeps SQLite on this PC and uses the shared admin
            password. Cloud keeps a local cache, signs in with email, and syncs
            to the hosted database. Switching mode signs you out.
            {!owner
              ? " Desk accounts cannot switch storage mode."
              : hosted
                ? " The hosted web app stays in cloud mode."
                : ""}
          </p>
        </div>
      </section>

      <section className="mb-4 border border-[var(--sc-border)] bg-white p-5">
        <h2 className="mb-3 font-[family-name:var(--font-display)] text-lg font-semibold">
          Password
        </h2>
        <p className="mb-4 text-sm text-[var(--sc-subtle)]">
          {mode === "cloud"
            ? "Change the password for the signed-in cloud account."
            : "The default local desk password stays forge-admin until you change it here. After a change, the stored hash is used instead of FORGE_ADMIN_PASSWORD."}
        </p>
        <div className="max-w-sm">
          <ChangePasswordForm />
        </div>
      </section>

      {mode === "cloud" && owner ? (
        <section className="mb-4 border border-[var(--sc-border)] bg-white p-5">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-lg font-semibold">
            Gym users
          </h2>
          <p className="mb-4 text-sm text-[var(--sc-subtle)]">
            Owners manage the plan catalog, storage mode, and desk accounts.
            Desk accounts run the front desk and can change their own password.
          </p>
          <div className="mb-6 max-w-sm">
            <AddDeskUserForm />
          </div>
          {users.length === 0 ? (
            <p className="text-sm text-[var(--sc-subtle)]">No users yet.</p>
          ) : (
            <ul className="space-y-4">
              {users.map((user) => (
                <li
                  key={user.id}
                  className="border-t border-[var(--sc-border)] pt-3 first:border-t-0 first:pt-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{user.email}</span>
                    <span className="text-xs uppercase tracking-wider text-[var(--sc-subtle)]">
                      {user.role}
                    </span>
                  </div>
                  {user.role === "desk" ? (
                    <ResetDeskPasswordForm userId={user.id} />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {mode === "cloud" ? (
        <section className="border border-[var(--sc-border)] bg-white p-5">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-lg font-semibold">
            Sync status
          </h2>
          <div className="rounded bg-[var(--sc-black)] p-3">
            <SyncStatus status={status} />
          </div>
          {!status.lastSyncAt && status.state === "idle" ? (
            <p className="mt-3 text-sm text-[var(--sc-subtle)]">
              No sync has completed yet. Use Sync now, or keep working — desk
              writes stay on this PC until the hosted database is reachable.
            </p>
          ) : null}
          {status.state === "error" || status.state === "offline" ? (
            <p className="mt-3 text-sm text-red-600">
              {status.lastError || status.message}
            </p>
          ) : null}
          {status.pendingCount === 0 && status.state === "synced" ? (
            <p className="mt-3 text-sm text-[var(--sc-subtle)]">
              Outbox is empty. Local cache matches the last successful pull.
            </p>
          ) : null}
          <p className="mt-3 text-xs text-[var(--sc-subtle)]">
            Hosted driver: {getHostedKind()}
            {hasTursoSecrets()
              ? " (Turso)"
              : " — TURSO_DATABASE_URL / TURSO_AUTH_TOKEN are unset, so the mock hosted SQLite file is used."}
          </p>
        </section>
      ) : (
        <section className="border border-[var(--sc-border)] bg-white p-5">
          <p className="text-sm text-[var(--sc-subtle)]">
            Local only is active. There is no cloud dependency and no sync
            status.
          </p>
        </section>
      )}
    </div>
  );
}

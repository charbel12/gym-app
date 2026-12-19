import { PageHeader } from "@/components/page-header";
import { ModeSwitch } from "@/components/mode-switch";
import { SyncStatus } from "@/components/sync-status";
import { getAppMode } from "@/data/context";
import { getSyncStatus } from "@/data/sync";
import { isHostedProcess } from "@/data/context";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";
import { getCloudSession } from "@/lib/auth";
import { ensureSeeded, getSettings } from "@/lib/queries";

export default async function SettingsPage() {
  await ensureSeeded();
  const settings = await getSettings();
  const mode = await getAppMode();
  const status = await getSyncStatus();
  const session = await getCloudSession();
  const hosted = isHostedProcess();

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Choose local-only storage or cloud sync. The same screens are used in both modes."
      />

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
            ) : null}
          </dl>
        </div>

        <div className="border border-[var(--sc-border)] bg-white p-5">
          <h2 className="mb-3 font-[family-name:var(--font-display)] text-lg font-semibold">
            Storage mode
          </h2>
          <div className="rounded bg-[var(--sc-black)] p-3">
            <ModeSwitch mode={mode} locked={hosted} />
          </div>
          <p className="mt-3 text-sm text-[var(--sc-subtle)]">
            Local only keeps SQLite on this PC and uses the shared admin
            password. Cloud keeps a local cache, signs in with email, and syncs
            to the hosted database. Switching mode signs you out.
          </p>
        </div>
      </section>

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

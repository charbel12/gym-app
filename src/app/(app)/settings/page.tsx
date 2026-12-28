import Link from "next/link";
import { CurrencySwitcher } from "@/components/currency-switcher";
import { PageHeader } from "@/components/page-header";
import { ReminderForm } from "@/components/settings/reminder-form";
import { Panel } from "@/components/panel";
import { ModeSwitch } from "@/components/mode-switch";
import {
  AddDeskUserForm,
  ChangePasswordForm,
  ExchangeRateForm,
  ResetDeskPasswordForm,
} from "@/components/settings/account-forms";
import { getAppMode } from "@/data/context";
import { getSyncStatus, listSyncRejections } from "@/data/sync";
import { dismissSyncRejectionAction, syncNowAction } from "@/lib/actions";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { isHostedProcess } from "@/data/context";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { getSettings, listUsers } from "@/lib/queries";

const RECORD_NAMES: Record<string, string> = {
  settings: "Settings",
  users: "Account",
  members: "Member",
  plans: "Plan",
  subscriptions: "Subscription",
  payments: "Payment",
  products: "Product",
  stock_moves: "Stock change",
  sales: "Sale",
  sale_items: "Sale line",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const settings = await getSettings();
  const mode = await getAppMode();
  const status = await getSyncStatus();
  const actor = await getActor();
  const session = actor?.session ?? null;
  const hosted = isHostedProcess();
  const owner = Boolean(actor && isOwnerRole(actor.role));
  const params = await searchParams;
  const coaches = settings.coaches
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  const users = mode === "cloud" && owner ? await listUsers() : [];
  const rejections =
    mode === "cloud" && !hosted ? await listSyncRejections() : [];
  const lastSync = status.lastSyncAt
    ? new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: settings.timezone,
      }).format(new Date(status.lastSyncAt))
    : "Never";

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />

      {params.error ? (
        <p role="alert" className="mb-4 text-sm text-danger">
          {params.error}
        </p>
      ) : null}

      <div className="space-y-4">
        {owner && !hosted && process.env.SPRING_CLUB_LOG_DIR ? (
          <p className="text-sm text-subtle">
            Something not working?{" "}
            <a href="/api/logs" download className="underline">
              Download the error log
            </a>
          </p>
        ) : null}
        <Panel title="Gym">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-subtle">Name</dt>
              <dd>{settings.gymName}</dd>
            </div>
            <div>
              <dt className="text-xs text-subtle">Gym id</dt>
              <dd>{settings.gymId}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-subtle">Signed in</dt>
              <dd className="break-words">
                {session ? `${session.email} · ${session.role}` : "Local admin"}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-xs text-subtle">Coaches</dt>
              <dd>{coaches.join(", ") || "—"}</dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Money">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>Show prices in</span>
              <CurrencySwitcher currency={settings.currency} />
            </div>
            <ExchangeRateForm rate={settings.usdToLbpRate} />
          </div>
        </Panel>

        {owner ? (
          <Panel title="WhatsApp reminders">
            <ReminderForm
              template={settings.reminderTemplate}
              countryCode={settings.defaultCountryCode}
              gymName={settings.gymName}
            />
          </Panel>
        ) : null}

        {owner && !hosted ? (
          <Panel title="Backups">
            <Link
              href="/settings/backups"
              className="text-sm font-medium underline"
            >
              Back up or restore the data
            </Link>
          </Panel>
        ) : null}

        {owner ? (
          <Panel title="Activity">
            <Link
              href="/settings/activity"
              className="text-sm font-medium underline"
            >
              See who did what
            </Link>
          </Panel>
        ) : null}

        <Panel title="Users">
          <p className="mb-3 text-sm text-subtle">
            {mode === "cloud"
              ? "Change the password for your account."
              : "Change the password for this PC. Other local sessions are signed out."}
          </p>
          <div className="max-w-sm">
            <ChangePasswordForm />
          </div>
          {mode === "cloud" && owner ? (
            <div className="mt-6 border-t border-line pt-4">
              <p className="mb-3 text-sm text-subtle">
                Owners manage plans, storage mode and desk accounts. Desk
                accounts run the front desk.
              </p>
              <div className="mb-4 max-w-sm">
                <AddDeskUserForm />
              </div>
              <ul className="space-y-4">
                {users.map((user) => (
                  <li key={user.id} className="border-t border-line pt-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium">{user.email}</span>
                      <span className="text-xs text-subtle capitalize">
                        {user.role}
                      </span>
                    </div>
                    {user.role === "desk" ? (
                      <ResetDeskPasswordForm userId={user.id} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Panel>

        <Panel title="Cloud and sync">
          <ModeSwitch mode={mode} locked={hosted || !owner} />
          <p className="mt-3 text-sm text-subtle">
            Local only keeps the data on this PC and uses the shared admin
            password. Cloud keeps a local copy, signs in with email, and syncs
            to the hosted database. Switching signs you out.
            {!owner
              ? " Desk accounts cannot switch."
              : hosted
                ? " The hosted web app stays in cloud mode."
                : ""}
          </p>

          {mode === "cloud" && !hosted ? (
            <div className="mt-4 border-t border-line pt-4">
              <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                <div>
                  <dt className="text-xs text-subtle">Last sync</dt>
                  <dd className="tabular-nums">{lastSync}</dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle">Waiting to send</dt>
                  <dd className="tabular-nums">{status.pendingCount}</dd>
                </div>
              </dl>
              <p
                className={`mt-2 text-sm ${status.state === "error" || status.state === "offline" ? "text-danger" : "text-subtle"}`}
              >
                {status.message}
              </p>
              <form action={syncNowAction} className="mt-3">
                <SubmitButton variant="secondary" pendingLabel="Syncing…">
                  Sync now
                </SubmitButton>
              </form>
              {rejections.length ? (
                <div className="mt-4">
                  <h3 className="text-sm font-semibold">
                    Changes the server did not accept
                  </h3>
                  <ul className="mt-2 divide-y divide-line">
                    {rejections.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                      >
                        <span>
                          {RECORD_NAMES[item.entity] ?? "Record"}: {item.reason}
                        </span>
                        <form action={dismissSyncRejectionAction}>
                          <input type="hidden" name="id" value={item.id} />
                          <Button type="submit" variant="secondary" size="sm">
                            Dismiss
                          </Button>
                        </form>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <details className="mt-3 text-xs text-subtle">
                <summary className="cursor-pointer py-1">Details</summary>
                <p className="mt-1">
                  Hosted driver: {getHostedKind()}
                  {hasTursoSecrets()
                    ? " (Turso)"
                    : " — TURSO_DATABASE_URL / TURSO_AUTH_TOKEN are unset, so the mock hosted SQLite file is used."}
                </p>
              </details>
            </div>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { faArrowLeft, faDownload } from "@fortawesome/free-solid-svg-icons";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { FaIcon } from "@/components/fa-icon";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import {
  BackupFolderForm,
  BackupNowButton,
  RestoreForm,
} from "@/components/settings/backup-forms";
import {
  daysSinceBackup,
  listBackups,
  readBackupOptions,
  restorePending,
} from "@/data/backup";
import { getAppMode, isHostedProcess } from "@/data/context";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { getSettings } from "@/lib/queries";

function kind(name: string) {
  if (name.startsWith("gym-manual-")) return "Made by hand";
  if (name.startsWith("gym-safety-")) return "Before a restore";
  if (name.startsWith("gym-replaced-")) return "Replaced by a restore";
  if (name.startsWith("gym-premigrate-")) return "Before an update";
  return "Daily";
}

export default async function BackupsPage() {
  const actor = await getActor();
  if (isHostedProcess() || !actor || !isOwnerRole(actor.role)) {
    redirect("/settings");
  }
  const settings = await getSettings();
  const backups = listBackups();
  const options = readBackupOptions();
  const age = daysSinceBackup();
  const local = (await getAppMode()) === "local";
  const when = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: settings.timezone,
  });

  return (
    <div className="max-w-3xl">
      <Link
        href="/settings"
        className="mb-2 inline-flex min-h-8 items-center gap-2 text-sm text-subtle hover:underline max-sm:min-h-11"
      >
        <FaIcon icon={faArrowLeft} />
        Settings
      </Link>
      <PageHeader
        title="Backups"
        description="One is made every day the app is used"
      />

      <div className="space-y-4">
        {age === null || age >= 3 ? (
          <p
            role="alert"
            className="rounded-lg bg-warning-tint p-3 text-sm text-warning"
          >
            {age === null
              ? "There is no backup yet."
              : `The last backup is ${age} days old.`}
          </p>
        ) : null}
        {restorePending() ? (
          <p role="status" className="rounded-lg bg-warning-tint p-3 text-sm text-warning">
            A restore is waiting. Close Spring Club Admin and open it again to
            finish.
          </p>
        ) : null}

        <Panel title="Back up">
          <div className="space-y-4">
            <p className="text-sm">
              Last good backup:{" "}
              {backups[0] ? when.format(new Date(backups[0].at)) : "never"}
            </p>
            <BackupNowButton />
            <BackupFolderForm folder={options.secondFolder} />
            {options.copyError ? (
              <p role="alert" className="text-sm text-danger">
                The last copy to that folder failed: {options.copyError}
              </p>
            ) : null}
            <p className="text-sm text-subtle">
              A backup on this PC is lost with this PC. Keep a copy on a USB
              drive or a cloud folder.
            </p>
          </div>
        </Panel>

        <Panel title="Saved backups" flush>
          <p className="p-4 text-sm text-subtle">
            A backup holds members&apos; personal details and password hashes.
            Keep downloaded files somewhere only you can reach.
          </p>
          {backups.length === 0 ? (
            <EmptyState>Nothing saved yet.</EmptyState>
          ) : (
            <DataTable
              columns={[
                { header: "Made" },
                { header: "Kind" },
                { header: "Size", end: true },
                { header: "", end: true },
              ]}
              rows={backups.map((b) => ({
                key: b.name,
                cells: [
                  when.format(new Date(b.at)),
                  kind(b.name),
                  `${Math.max(1, Math.round(b.bytes / 1024)).toLocaleString("en-US")} KB`,
                  <a
                    key="get"
                    href={`/api/backups/${b.name}`}
                    download
                    className="inline-flex min-h-8 items-center gap-2 text-sm font-medium underline max-sm:min-h-11"
                  >
                    <FaIcon icon={faDownload} />
                    Download
                  </a>,
                ],
              }))}
            />
          )}
        </Panel>

        <Panel title="Restore">
          {local ? (
            <RestoreForm />
          ) : (
            <p className="text-sm text-subtle">
              Restore is off in cloud mode: syncing would mix the old data with
              the new. The hosted database has its own backups.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { faFloppyDisk, faUpload } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormError } from "@/components/form-fields";
import { Spinner } from "@/components/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/components/use-action";
import {
  backupNowAction,
  confirmRestoreAction,
  setBackupFolderAction,
} from "@/lib/actions";

export function BackupNowButton() {
  const { error, pending, run } = useAction(backupNowAction, {
    success: "Backup saved",
  });
  return (
    <div className="space-y-2">
      <Button disabled={pending} onClick={() => run(new FormData())}>
        {pending ? <Spinner /> : <FaIcon icon={faFloppyDisk} />}
        Back up now
      </Button>
      <FormError>{error}</FormError>
    </div>
  );
}

export function BackupFolderForm({ folder }: { folder: string }) {
  const { error, pending, run } = useAction(setBackupFolderAction, {
    success: "Folder saved",
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run(new FormData(event.currentTarget));
      }}
      className="space-y-2"
    >
      <Label htmlFor="folder">
        Also copy each backup to this folder (a USB drive or cloud folder)
      </Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="folder"
          name="folder"
          defaultValue={folder}
          placeholder="D:\SpringClubBackups"
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary" disabled={pending}>
          Save folder
        </Button>
      </div>
      <FormError>{error}</FormError>
    </form>
  );
}

type Summary = {
  members: number;
  payments: number;
  sales: number;
  latest: string | null;
};
type Check = { backup: Summary; current: Summary };

export function RestoreForm() {
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { error, pending, onSubmit } = useAction(confirmRestoreAction, {
    success: "Ready. Restart the app to finish.",
    onSuccess: () => setCheck(null),
  });

  async function upload(file: File | undefined) {
    setCheck(null);
    setProblem(null);
    if (!file) return;
    setChecking(true);
    try {
      const response = await fetch("/api/backups/restore", {
        method: "POST",
        body: file,
      });
      const result = await response.json();
      if (result.error) setProblem(result.error);
      else setCheck(result);
    } catch {
      setProblem("The file could not be read");
    } finally {
      setChecking(false);
    }
  }

  const rows = [
    ["Members", "members"],
    ["Payments", "payments"],
    ["Sales", "sales"],
    ["Latest record", "latest"],
  ] as const;
  const show = (value: string | number | null) =>
    typeof value === "string" ? value.slice(0, 10) : (value ?? "—");

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="restore-file">Backup file</Label>
        <Input
          id="restore-file"
          type="file"
          accept=".sqlite"
          onChange={(event) => upload(event.target.files?.[0])}
        />
      </div>
      {checking ? <p className="text-sm text-subtle">Checking…</p> : null}
      <FormError>{problem}</FormError>
      {check ? (
        <form onSubmit={onSubmit} className="space-y-3">
          <table className="w-full max-w-md text-sm tabular-nums">
            <thead className="text-xs text-subtle">
              <tr>
                <th />
                <th className="text-end font-medium">In the file</th>
                <th className="text-end font-medium">Now</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, key]) => (
                <tr key={key} className="border-t border-line">
                  <td className="py-1">{label}</td>
                  <td className="text-end">{show(check.backup[key])}</td>
                  <td className="text-end">{show(check.current[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm text-danger">
            Restoring replaces all current data, including the password. The
            data you have now is backed up first.
          </p>
          <div className="space-y-1">
            <Label htmlFor="confirm">Type RESTORE to confirm</Label>
            <Input id="confirm" name="confirm" required className="max-w-48" />
          </div>
          <Button type="submit" variant="destructive" disabled={pending}>
            <FaIcon icon={faUpload} />
            Restore this file
          </Button>
          <FormError>{error}</FormError>
        </form>
      ) : null}
    </div>
  );
}

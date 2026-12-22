import { cache } from "react";
import { eq } from "drizzle-orm";
import { getOperationalDb, isHostedProcess } from "@/db";

export { isHostedProcess };
import { getHostedKind } from "@/db/hosted";
import { settings } from "@/db/schema";
import { qGet } from "./exec";

export const DEFAULT_GYM_ID = 1;

export type AppMode = "local" | "cloud";

export function envModeOverride(): AppMode | null {
  const raw = process.env.SPRING_CLUB_MODE?.trim().toLowerCase();
  if (raw === "cloud" || raw === "local") return raw;
  return null;
}

export const getStoredMode = cache(async function getStoredMode(): Promise<AppMode> {
  if (isHostedProcess()) return "cloud";
  const override = envModeOverride();
  if (override) return override;
  const db = await getOperationalDb();
  const row = await qGet(db.select().from(settings).limit(1));
  return row?.mode === "cloud" ? "cloud" : "local";
});

export async function getAppMode(): Promise<AppMode> {
  return getStoredMode();
}

export async function isCloudMode() {
  return (await getAppMode()) === "cloud";
}

export async function isDeskCloud() {
  return !isHostedProcess() && (await isCloudMode());
}

/** The hosted app a desk signs in to and syncs with, if it has one. */
export function cloudServerUrl() {
  if (isHostedProcess()) return "";
  return process.env.SPRING_CLUB_CLOUD_URL?.trim().replace(/\/$/, "") || "";
}

export function currentGymId() {
  return DEFAULT_GYM_ID;
}

export async function getHostedStatusKind() {
  return getHostedKind();
}

export async function readSettingsRow() {
  const db = await getOperationalDb();
  const gymId = currentGymId();
  const scoped = await qGet(
    db.select().from(settings).where(eq(settings.gymId, gymId)).limit(1),
  );
  if (scoped) return scoped;
  return qGet(db.select().from(settings).limit(1));
}

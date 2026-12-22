import { getOperationalDb, isHostedProcess } from "@/db";
import { getHostedDb } from "@/db/hosted";
import { users } from "@/db/schema";
import { cloudServerUrl, getAppMode } from "@/data/context";
import { qGet } from "@/data/exec";
import { needsLocalPassword } from "./auth";

/**
 * What still has to be chosen before anyone can sign in. A hosted app takes its
 * first owner from the environment, and a desk with a server never makes one.
 */
export async function getSetupKind(): Promise<"local" | "cloud-owner" | null> {
  if (isHostedProcess()) return null;
  if ((await getAppMode()) === "local") {
    return (await needsLocalPassword()) ? "local" : null;
  }
  if (cloudServerUrl()) return null;
  const own = await qGet((await getOperationalDb()).select().from(users).limit(1));
  if (own) return null;
  const hosted = await qGet((await getHostedDb()).select().from(users).limit(1));
  return hosted ? null : "cloud-owner";
}

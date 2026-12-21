import { getAppMode } from "@/data/context";
import {
  getCloudSession,
  isAuthenticated,
  type CloudSession,
} from "@/lib/auth";

export type ActorRole = "owner" | "desk" | "local";

export type Actor = {
  role: ActorRole;
  session: CloudSession | null;
};

export async function getActor(): Promise<Actor | null> {
  if (!(await isAuthenticated())) return null;
  const mode = await getAppMode();
  if (mode !== "cloud") {
    return { role: "local", session: null };
  }
  const session = await getCloudSession();
  if (!session) return null;
  return { role: session.role, session };
}

export function isOwnerRole(role: ActorRole) {
  return role === "owner" || role === "local";
}

export async function requireActor() {
  const actor = await getActor();
  if (!actor) return { error: "Sign in required" } as const;
  return actor;
}

export async function requireOwner() {
  const actor = await requireActor();
  if ("error" in actor) return actor;
  if (!isOwnerRole(actor.role)) {
    return { error: "Owner access required" } as const;
  }
  return actor;
}

import { UNUSABLE_PASSWORD } from "@/lib/password";

/** Columns that belong to one device. Sync neither sends nor accepts them. */
const DEVICE_ONLY: Record<string, string[]> = {
  settings: ["adminPasswordHash", "mode", "sessionVersion"],
  users: ["localLoginAt"],
};

export function withoutDeviceFields(
  entity: string,
  payload: Record<string, unknown>,
) {
  const clean = { ...payload };
  for (const field of DEVICE_ONLY[entity] ?? []) delete clean[field];
  if (entity === "users" && clean.passwordHash === UNUSABLE_PASSWORD) {
    delete clean.passwordHash;
  }
  return clean;
}

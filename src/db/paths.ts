import path from "node:path";

export function getDataDir() {
  return process.env.SPRING_CLUB_DATA_DIR || path.join(process.cwd(), "data");
}

export function getLocalDbPath() {
  return path.join(getDataDir(), "gym.sqlite");
}

export function getBackupDir() {
  return path.join(getDataDir(), "backups");
}

export function getHostedMockDbPath() {
  return path.join(getDataDir(), "hosted.sqlite");
}

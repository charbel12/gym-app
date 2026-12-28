import fs from "node:fs";
import path from "node:path";
import { isHostedProcess } from "@/data/context";
import { getActor, isOwnerRole } from "@/lib/permissions";

/** Oldest first. Written by the desktop app, which says where. */
const FILES = ["install.log", "app.old.log", "app.log"];

export async function GET() {
  const actor = await getActor();
  if (isHostedProcess() || !actor || !isOwnerRole(actor.role)) {
    return new Response("Owner access required", { status: 403 });
  }
  const dir = process.env.SPRING_CLUB_LOG_DIR;
  if (!dir) return new Response("Not found", { status: 404 });
  const text = FILES.map((name) => {
    const file = path.join(/*turbopackIgnore: true*/ dir, name);
    return fs.existsSync(file)
      ? `===== ${name}\n${fs.readFileSync(file, "utf8")}`
      : "";
  }).join("");
  return new Response(text || "Nothing has been logged yet.\n", {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": 'attachment; filename="spring-club-log.txt"',
      "cache-control": "no-store",
    },
  });
}

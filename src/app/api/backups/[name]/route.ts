import fs from "node:fs";
import { Readable } from "node:stream";
import { backupPath } from "@/data/backup";
import { isHostedProcess } from "@/data/context";
import { noteActivity } from "@/data/mutations";
import { getActor, isOwnerRole } from "@/lib/permissions";

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/backups/[name]">,
) {
  const actor = await getActor();
  if (isHostedProcess() || !actor || !isOwnerRole(actor.role)) {
    return new Response("Owner access required", { status: 403 });
  }
  const { name } = await ctx.params;
  const file = backupPath(name);
  if (!file) return new Response("Not found", { status: 404 });
  await noteActivity(
    { email: actor.session?.email ?? "Local admin", role: actor.role },
    "backup.download",
    `Downloaded ${name}`,
  );
  return new Response(
    Readable.toWeb(fs.createReadStream(file)) as ReadableStream,
    {
      headers: {
        "content-type": "application/vnd.sqlite3",
        "content-disposition": `attachment; filename="${name}"`,
        "cache-control": "no-store",
      },
    },
  );
}

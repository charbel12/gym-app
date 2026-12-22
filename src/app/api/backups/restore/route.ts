import { MAX_UPLOAD_BYTES, stageRestore } from "@/data/backup";
import { getAppMode, isHostedProcess } from "@/data/context";
import { getActor, isOwnerRole } from "@/lib/permissions";

const refuse = (error: string, status = 400) =>
  Response.json({ error }, { status });

/** Step one of a restore: check the file and describe it. Nothing changes. */
export async function POST(request: Request) {
  // Another site must not be able to post a file with the owner's cookie.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) {
    return refuse("Refused", 403);
  }
  const actor = await getActor();
  if (isHostedProcess() || !actor || !isOwnerRole(actor.role)) {
    return refuse("Owner access required", 403);
  }
  if ((await getAppMode()) !== "local") {
    return refuse("Restore works in Local only mode");
  }
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) {
    return refuse("That file is too large", 413);
  }
  try {
    return Response.json(
      stageRestore(Buffer.from(await request.arrayBuffer())),
    );
  } catch (error) {
    return refuse(
      error instanceof Error ? error.message : "That file cannot be used",
    );
  }
}

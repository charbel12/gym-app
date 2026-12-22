import { NextResponse } from "next/server";
import { runDeskSync } from "@/data/sync";
import { getSyncToken } from "@/lib/auth";
import { assertSameOriginMutation } from "@/lib/csrf";
import { requireActor } from "@/lib/permissions";

/** The desk's own page asks for a sync, so no page render waits on the network. */
export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  if (blocked) return blocked;

  const actor = await requireActor();
  if ("error" in actor) {
    return NextResponse.json({ error: actor.error }, { status: 401 });
  }

  return NextResponse.json(await runDeskSync(await getSyncToken()));
}

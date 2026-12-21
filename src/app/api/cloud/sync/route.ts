import { NextResponse } from "next/server";
import { assertSameOriginMutation } from "@/lib/csrf";
import { readCloudSessionToken } from "@/lib/auth";
import {
  applyChanges,
  collectChangesSince,
  type SyncChange,
} from "@/data/sync";
import { getHostedDb } from "@/db/hosted";
import { isHostedProcess } from "@/db";

function tokenFrom(request: Request) {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)spring_cloud_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function POST(request: Request) {
  const blocked = assertSameOriginMutation(request);
  // Desk sync is server-to-server and may omit Sec-Fetch-Site.
  if (blocked && request.headers.get("sec-fetch-site")) {
    return blocked;
  }

  const session = readCloudSessionToken(tokenFrom(request));
  if (!session) {
    return NextResponse.json({ error: "Cloud sign-in required" }, { status: 401 });
  }

  let body: { changes?: SyncChange[]; cursor?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid sync payload" }, { status: 400 });
  }

  try {
    const hosted = await getHostedDb();
    if (body.changes?.length) {
      await applyChanges(hosted, body.changes, session.gymId);
    }
    const pulled = await collectChangesSince(body.cursor ?? null, session.gymId);
    return NextResponse.json({
      ok: true,
      hosted: isHostedProcess(),
      changes: pulled.changes,
      cursor: pulled.cursor,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    const status = message.includes("outside gym") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "spring-club-sync",
  });
}

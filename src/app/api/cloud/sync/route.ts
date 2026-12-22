import { NextResponse } from "next/server";
import { assertSameOriginMutation } from "@/lib/csrf";
import { readSessionUser } from "@/lib/auth";
import { collectChangesSince } from "@/data/sync";
import { applyClientChanges } from "@/data/sync-policy";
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

  const hosted = await getHostedDb();
  const session = await readSessionUser(tokenFrom(request), hosted);
  if (!session) {
    return NextResponse.json({ error: "Cloud sign-in required" }, { status: 401 });
  }

  let body: { changes?: unknown; cursor?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid sync payload" }, { status: 400 });
  }

  try {
    const rejected = await applyClientChanges(
      hosted,
      Array.isArray(body?.changes) ? body.changes : [],
      session,
    );
    const pulled = await collectChangesSince(
      typeof body?.cursor === "string" ? body.cursor : null,
      session.gymId,
    );
    return NextResponse.json({
      ok: true,
      hosted: isHostedProcess(),
      changes: pulled.changes,
      cursor: pulled.cursor,
      rejected,
    });
  } catch (error) {
    console.error("Sync failed:", error);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "spring-club-sync",
  });
}

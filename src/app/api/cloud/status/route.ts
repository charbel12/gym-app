import { NextResponse } from "next/server";
import { getSyncStatus } from "@/data/sync";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";
import { readCloudSessionToken } from "@/lib/auth";

function tokenFrom(request: Request) {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)spring_cloud_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function GET(request: Request) {
  const session = readCloudSessionToken(tokenFrom(request));
  if (!session) {
    return NextResponse.json({ error: "Cloud sign-in required" }, { status: 401 });
  }

  const status = await getSyncStatus();
  return NextResponse.json({
    ...status,
    gymId: session.gymId,
    tursoConfigured: hasTursoSecrets(),
    hostedKind: getHostedKind(),
  });
}

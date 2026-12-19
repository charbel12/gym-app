import { NextResponse } from "next/server";
import { getSyncStatus } from "@/data/sync";
import { getHostedKind, hasTursoSecrets } from "@/db/hosted";

export async function GET() {
  const status = await getSyncStatus();
  return NextResponse.json({
    ...status,
    tursoConfigured: hasTursoSecrets(),
    hostedKind: getHostedKind(),
  });
}

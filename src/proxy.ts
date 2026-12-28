import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Block cross-site mutations when Sec-Fetch-Site is present and not same-origin/none. */
export function proxy(request: NextRequest) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return NextResponse.next();
  }

  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json(
      { error: "Cross-site mutation blocked" },
      { status: 403 },
    );
  }

  return NextResponse.next();
}

export const config = {
  // Restore is left out: the proxy would cut its upload off at 10 MB. That
  // route checks the origin itself.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/backups/restore).*)",
  ],
};

import { NextResponse } from "next/server";
import { signUserToken, verifyCloudUser } from "@/lib/auth";
import {
  TOO_MANY_ATTEMPTS,
  clearAttempts,
  takeAttempt,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid login payload" }, { status: 400 });
  }
  const email = String(body?.email || "");
  const password = String(body?.password || "");
  if (!takeAttempt(email, request.headers)) {
    return NextResponse.json({ error: TOO_MANY_ATTEMPTS }, { status: 429 });
  }
  const user = await verifyCloudUser(email, password);
  if (!user) {
    return NextResponse.json(
      { error: "Incorrect email or password" },
      { status: 401 },
    );
  }
  clearAttempts(email, request.headers);
  return NextResponse.json({
    ok: true,
    token: await signUserToken(user),
    user: {
      id: user.id,
      gymId: user.gymId,
      email: user.email,
      role: user.role,
      sessionVersion: user.sessionVersion,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
  });
}

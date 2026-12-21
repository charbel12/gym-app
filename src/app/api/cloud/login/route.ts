import { NextResponse } from "next/server";
import { signCloudSession, verifyCloudUser } from "@/lib/auth";

export async function POST(request: Request) {
  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid login payload" }, { status: 400 });
  }
  const email = String(body.email || "");
  const password = String(body.password || "");
  const user = await verifyCloudUser(email, password);
  if (!user) {
    return NextResponse.json(
      { error: "Incorrect email or password" },
      { status: 401 },
    );
  }
  const token = signCloudSession({
    userId: user.id,
    gymId: user.gymId,
    email: user.email,
    role: user.role,
  });
  return NextResponse.json({
    ok: true,
    token,
    user: {
      id: user.id,
      gymId: user.gymId,
      email: user.email,
      role: user.role,
    },
  });
}

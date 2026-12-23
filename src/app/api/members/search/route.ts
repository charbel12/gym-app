import { getActor } from "@/lib/permissions";
import { listMembers } from "@/lib/queries";

/** The top bar's results while typing. */
export async function GET(request: Request) {
  if (!(await getActor())) return new Response("Sign in", { status: 401 });
  const term = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (!term) return Response.json([]);
  const { rows } = await listMembers(term.slice(0, 80));
  return Response.json(
    rows.slice(0, 8).map((m) => ({
      id: m.id,
      name: m.fullName,
      phone: m.phone,
    })),
  );
}

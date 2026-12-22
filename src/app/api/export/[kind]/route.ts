import { EXPORTS, exportRows } from "@/data/export";
import { noteActivity } from "@/data/mutations";
import { CSV_BOM, csvRow } from "@/lib/csv";
import { getActor, isOwnerRole } from "@/lib/permissions";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/export/[kind]">,
) {
  const actor = await getActor();
  if (!actor || !isOwnerRole(actor.role)) {
    return new Response("Owner access required", { status: 403 });
  }
  const { kind: raw } = await ctx.params;
  const kind = EXPORTS.find((k) => k === raw);
  if (!kind) return new Response("Not found", { status: 404 });

  const { header, rows } = await exportRows(
    kind,
    new URL(request.url).searchParams,
  );
  await noteActivity(
    { email: actor.session?.email ?? "Local admin", role: actor.role },
    "data.export",
    `Exported ${kind}`,
  );

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(CSV_BOM + csvRow(header)));
    },
    async pull(controller) {
      let chunk = "";
      for (let i = 0; i < 200; i++) {
        const next = await rows.next();
        if (next.done) {
          if (chunk) controller.enqueue(encoder.encode(chunk));
          controller.close();
          return;
        }
        chunk += csvRow(next.value);
      }
      controller.enqueue(encoder.encode(chunk));
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${kind}.csv"`,
      "cache-control": "no-store",
    },
  });
}

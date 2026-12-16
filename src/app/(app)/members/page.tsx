import Link from "next/link";
import { connection } from "next/server";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MemberForms } from "@/components/members/member-forms";
import { ensureSeeded, listMembers, listSubscriptions } from "@/lib/queries";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; id?: string }>;
}) {
  await connection();
  ensureSeeded();
  const params = await searchParams;
  const members = listMembers(params.q);
  const subs = listSubscriptions();
  const selectedId = params.id ? Number(params.id) : members[0]?.id;
  const selected = members.find((m) => m.id === selectedId) ?? null;
  const selectedSubs = selected
    ? subs.filter((s) => s.memberId === selected.id)
    : [];

  return (
    <div>
      <PageHeader
        title="Members"
        description={`${members.length} shown · profiles, plans, and status`}
        action={<MemberForms mode="create" />}
      />

      <form className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Search name, phone, email…"
          className="h-10 max-w-sm bg-white"
        />
        <Button type="submit" variant="secondary" className="h-10 border bg-white">
          Search
        </Button>
      </form>

      {members.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--forge-border)] bg-white p-8 text-center">
          <p className="text-[var(--forge-subtle)]">No members match that search.</p>
          <div className="mt-4">
            <MemberForms mode="create" />
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="overflow-hidden rounded-[10px] border border-[var(--forge-border)] bg-white">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Ends</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => {
                  const sub = subs.find(
                    (s) =>
                      s.memberId === m.id &&
                      (s.status === "active" || s.status === "frozen"),
                  );
                  const active = m.id === selectedId;
                  return (
                    <TableRow
                      key={m.id}
                      className={
                        active
                          ? "bg-[#F2F9E0] hover:bg-[#F2F9E0]"
                          : "hover:bg-[#FAFBF8]"
                      }
                    >
                      <TableCell>
                        <Link
                          href={`/members?id=${m.id}${params.q ? `&q=${encodeURIComponent(params.q)}` : ""}`}
                          className="font-medium hover:underline"
                        >
                          {m.fullName}
                        </Link>
                      </TableCell>
                      <TableCell>{sub?.planName ?? "—"}</TableCell>
                      <TableCell>
                        <StatusBadge status={m.status} />
                      </TableCell>
                      <TableCell>{sub?.endDate ?? "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {selected ? (
            <div className="rounded-[10px] border border-[var(--forge-border)] bg-white p-6">
              <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold">
                {selected.fullName}
              </h2>
              <p className="mt-1 text-sm text-[var(--forge-subtle)]">
                {[selected.email, selected.phone].filter(Boolean).join(" · ") ||
                  "No contact on file"}
              </p>
              <div className="mt-4 space-y-3 text-sm">
                <div>
                  <p className="text-xs text-[var(--forge-subtle)]">Status</p>
                  <StatusBadge status={selected.status} />
                </div>
                <div>
                  <p className="text-xs text-[var(--forge-subtle)]">Notes</p>
                  <p>{selected.notes || "—"}</p>
                </div>
                <div>
                  <p className="mb-1 text-xs text-[var(--forge-subtle)]">
                    Subscriptions
                  </p>
                  {selectedSubs.length === 0 ? (
                    <p className="text-[var(--forge-subtle)]">None yet</p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedSubs.slice(0, 3).map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-2 border-t border-[var(--forge-border)] pt-2"
                        >
                          <span>
                            {s.planName} · ends {s.endDate}
                          </span>
                          <StatusBadge status={s.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div className="mt-6">
                <MemberForms mode="edit" member={selected} />
              </div>
              <Link
                href={`/members/${selected.id}`}
                className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-lg border border-[var(--forge-border)] bg-white text-sm font-medium hover:bg-[#FAFBF8]"
              >
                Full detail
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

import Link from "next/link";
import { faArrowRight, faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { FaIcon } from "@/components/fa-icon";
import { SubmitButton } from "@/components/submit-button";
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
import { Pagination } from "@/components/pagination";
import {
  PAGE_SIZE,
  getMember,
  getMemberSubscriptions,
  getSettings,
  listMembers,
  listPlans,
  getToday,
} from "@/lib/queries";
import { memberState, subscriptionState } from "@/lib/membership";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; id?: string; page?: string }>;
}) {
  const params = await searchParams;
  const { rows: members, total, page } = await listMembers(
    params.q,
    params.page,
  );
  const subs = await getMemberSubscriptions(members.map((m) => m.id));
  const settings = await getSettings();
  const today = await getToday();
  const plans = await listPlans(true);
  const selectedId = params.id ? Number(params.id) : members[0]?.id;
  // The selected member may be on another page or outside the search.
  const onPage = members.find((m) => m.id === selectedId);
  const selected =
    onPage ?? (selectedId ? await getMember(selectedId) : undefined) ?? null;
  const selectedSubs = onPage
    ? subs.filter((s) => s.memberId === onPage.id)
    : selected
      ? await getMemberSubscriptions([selected.id])
      : [];

  const createForm = (
    <MemberForms
      mode="create"
      plans={plans}
      currency={settings.currency}
      usdToLbpRate={settings.usdToLbpRate}
    />
  );

  return (
    <div>
      <PageHeader
        title="Members"
        description={`${total} ${params.q ? "matching" : "in total"} · profiles, plans, and status`}
        action={createForm}
      />

      <form className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Search name, phone, email…"
          className="h-10 max-w-sm bg-white"
        />
        <SubmitButton
          variant="secondary"
          pendingLabel="Searching…"
          className="h-10 border bg-white"
        >
          <FaIcon icon={faMagnifyingGlass} />
          Search
        </SubmitButton>
      </form>

      {members.length === 0 ? (
        <div className="border border-[var(--sc-border)] bg-white p-8 text-center">
          <p className="text-[var(--sc-subtle)]">No members match that search.</p>
          <div className="mt-4">
            {createForm}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="overflow-hidden border border-[var(--sc-border)] bg-white">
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
                  const own = subs.filter((s) => s.memberId === m.id);
                  const sub = own.find((s) => {
                    const state = subscriptionState(s, today);
                    return state === "active" || state === "frozen";
                  });
                  const active = m.id === selectedId;
                  const href = `/members?id=${m.id}${params.q ? `&q=${encodeURIComponent(params.q)}` : ""}${page > 1 ? `&page=${page}` : ""}`;
                  return (
                    <TableRow
                      key={m.id}
                      className={
                        active
                          ? "relative cursor-pointer bg-[#fff8d6] transition-colors hover:bg-[#fff8d6]"
                          : "relative cursor-pointer transition-colors hover:bg-[#f7f7f7]"
                      }
                    >
                      <TableCell>
                        <Link
                          href={href}
                          prefetch={false}
                          aria-current={active ? "true" : undefined}
                          className="font-medium after:absolute after:inset-0 hover:underline focus-visible:underline"
                        >
                          {m.fullName}
                        </Link>
                      </TableCell>
                      <TableCell>{sub?.planName ?? "—"}</TableCell>
                      <TableCell>
                        <StatusBadge status={memberState(m, own, today)} />
                      </TableCell>
                      <TableCell>{sub?.endDate ?? "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pagination
              pathname="/members"
              params={params}
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
            />
          </div>

          {selected ? (
            <div className="border border-[var(--sc-border)] bg-white p-6">
              <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold">
                {selected.fullName}
              </h2>
              <p className="mt-1 text-sm text-[var(--sc-subtle)]">
                {[selected.email, selected.phone].filter(Boolean).join(" · ") ||
                  "No contact on file"}
              </p>
              <div className="mt-4 space-y-3 text-sm">
                <div>
                  <p className="text-xs text-[var(--sc-subtle)]">Status</p>
                  <StatusBadge status={memberState(selected, selectedSubs, today)} />
                </div>
                <div>
                  <p className="text-xs text-[var(--sc-subtle)]">Notes</p>
                  <p>{selected.notes || "—"}</p>
                </div>
                <div>
                  <p className="mb-1 text-xs text-[var(--sc-subtle)]">
                    Subscriptions
                  </p>
                  {selectedSubs.length === 0 ? (
                    <p className="text-[var(--sc-subtle)]">None yet</p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedSubs.slice(0, 3).map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-2 border-t border-[var(--sc-border)] pt-2"
                        >
                          <span>
                            {s.planName} · ends {s.endDate}
                          </span>
                          <StatusBadge status={subscriptionState(s, today)} />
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
                className="sc-pressable mt-3 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--sc-border)] bg-white text-sm font-medium hover:bg-[#f7f7f7]"
              >
                <FaIcon icon={faArrowRight} />
                Full detail
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

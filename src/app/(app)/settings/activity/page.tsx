import Link from "next/link";
import { redirect } from "next/navigation";
import { faArrowLeft, faFilter } from "@fortawesome/free-solid-svg-icons";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { FaIcon } from "@/components/fa-icon";
import { NativeSelect } from "@/components/form-fields";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { Panel } from "@/components/panel";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isDate } from "@/lib/dates";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { PAGE_SIZE, getSettings, listActivity } from "@/lib/queries";

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{
    person?: string;
    action?: string;
    date?: string;
    page?: string;
  }>;
}) {
  const actor = await getActor();
  if (!actor || !isOwnerRole(actor.role)) redirect("/settings");
  const params = await searchParams;
  const settings = await getSettings();
  const data = await listActivity({
    ...params,
    date: isDate(params.date) ? params.date : undefined,
  });
  const when = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: settings.timezone,
  });

  return (
    <div>
      <Link
        href="/settings"
        className="mb-2 inline-flex min-h-8 items-center gap-2 text-sm text-subtle hover:underline max-sm:min-h-11"
      >
        <FaIcon icon={faArrowLeft} />
        Settings
      </Link>
      <PageHeader title="Activity" description="Who did what, newest first" />

      <form
        key={`${params.person}:${params.action}:${params.date}`}
        className="mb-4 flex flex-wrap items-end gap-2"
      >
        {(
          [
            ["person", "Person", data.people],
            ["action", "Action", data.actions],
          ] as const
        ).map(([name, label, values]) => (
          <div key={name} className="space-y-1">
            <Label htmlFor={name}>{label}</Label>
            <NativeSelect
              id={name}
              name={name}
              defaultValue={params[name] ?? ""}
              className="w-52"
            >
              <option value="">All</option>
              {values.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </NativeSelect>
          </div>
        ))}
        <div className="space-y-1">
          <Label htmlFor="date">Date</Label>
          <Input
            id="date"
            type="date"
            name="date"
            defaultValue={params.date ?? ""}
            className="w-44"
          />
        </div>
        <SubmitButton variant="secondary" pendingLabel="Loading…">
          <FaIcon icon={faFilter} />
          Apply
        </SubmitButton>
      </form>

      <Panel flush>
        {data.rows.length === 0 ? (
          <EmptyState>Nothing matches.</EmptyState>
        ) : (
          <DataTable
            columns={[
              { header: "When" },
              { header: "Person" },
              { header: "What happened" },
            ]}
            rows={data.rows.map((r) => ({
              key: r.id,
              cells: [
                when.format(new Date(r.createdAt)),
                r.actorEmail,
                <span key="what" className="whitespace-normal">
                  {r.summary}
                </span>,
              ],
            }))}
          />
        )}
        <Pagination
          pathname="/settings/activity"
          params={params}
          page={data.page}
          pageSize={PAGE_SIZE}
          total={data.count}
        />
      </Panel>
    </div>
  );
}

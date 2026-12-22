import Link from "next/link";
import { redirect } from "next/navigation";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import { ClassTypeDialog, CoachDialog } from "@/components/classes/class-forms";
import { FaIcon } from "@/components/fa-icon";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { CLASS_COLORS, type ClassColor } from "@/lib/classes";
import { getActor, isOwnerRole } from "@/lib/permissions";
import { listClassTypes, listCoaches } from "@/lib/queries";
import { cn } from "@/lib/utils";

export default async function ClassSetupPage() {
  const actor = await getActor();
  if (!actor || !isOwnerRole(actor.role)) redirect("/schedule");
  const types = await listClassTypes();
  const coaches = await listCoaches();

  return (
    <div className="max-w-3xl">
      <Link
        href="/schedule"
        className="mb-2 inline-flex min-h-8 items-center gap-2 text-sm text-subtle hover:underline max-sm:min-h-11"
      >
        <FaIcon icon={faArrowLeft} />
        Classes
      </Link>
      <PageHeader title="Classes and coaches" action={<CoachDialog />} />
      <div className="space-y-4">
        <Panel title="Classes">
          <ul className="mb-3 divide-y divide-line">
            {types.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                <span
                  className={cn(
                    "size-3 rounded-full",
                    CLASS_COLORS[t.color as ClassColor] ?? "bg-brand",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t.name}</span>
                  <span className="block text-xs text-subtle">
                    {t.durationMinutes} min · {t.capacity} places
                    {t.active ? "" : " · Inactive"}
                  </span>
                </span>
                <ClassTypeDialog type={t} />
              </li>
            ))}
          </ul>
          <ClassTypeDialog />
        </Panel>
        <Panel title="Coaches">
          <ul className="divide-y divide-line">
            {coaches.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.name}</span>
                  <span className="block text-xs text-subtle">
                    {c.phone ?? "No phone"}
                    {c.active ? "" : " · Inactive"}
                  </span>
                </span>
                <CoachDialog coach={c} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

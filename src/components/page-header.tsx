export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[var(--sc-ink)]">
          {title}
        </h1>
        {description ? (
          <p className="mt-0.5 text-xs text-[var(--sc-subtle)]">{description}</p>
        ) : null}
      </div>
      {action}
    </header>
  );
}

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
    <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-[var(--forge-ink)]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-sm text-[var(--forge-subtle)]">{description}</p>
        ) : null}
      </div>
      {action}
    </header>
  );
}

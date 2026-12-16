export default function AppLoading() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-7 w-40 bg-[var(--sc-muted)]" />
      <div className="h-3 w-64 bg-[var(--sc-muted)]" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 border border-[var(--sc-border)] bg-[var(--sc-muted)]" />
        ))}
      </div>
      <div className="h-48 border border-[var(--sc-border)] bg-[var(--sc-muted)]" />
    </div>
  );
}

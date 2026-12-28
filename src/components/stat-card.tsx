import Link from "next/link";

export function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  href?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-lg border border-line bg-surface p-4">
      <span aria-hidden className="sc-stripe absolute inset-x-0 top-0 h-1" />
      <p className="text-xs text-subtle">{label}</p>
      <p className="mt-1 font-heading text-2xl font-bold tracking-tight tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-subtle">{hint}</p> : null}
      {href ? (
        <Link
          href={href}
          prefetch={false}
          className="mt-1 inline-block text-xs font-medium underline after:absolute after:inset-0"
        >
          Open<span className="sr-only"> {label}</span>
        </Link>
      ) : null}
    </div>
  );
}

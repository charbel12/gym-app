export function EmptyState({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 p-8 text-center">
      <p className="text-sm text-subtle">{children}</p>
      {action}
    </div>
  );
}

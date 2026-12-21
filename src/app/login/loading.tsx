export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <div
        className="w-full max-w-sm space-y-5 border border-[var(--sc-border)] bg-white p-6"
        aria-busy="true"
        aria-label="Loading"
      >
        <div className="sc-skel h-7 w-36" />
        <div className="h-1 w-12 bg-[var(--sc-yellow)]" />
        <div className="sc-skel h-3 w-52" />
        <div className="sc-skel h-9 w-full" />
        <div className="sc-skel h-9 w-full" />
      </div>
    </div>
  );
}

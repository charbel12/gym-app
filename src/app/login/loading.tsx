export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div
        className="w-full max-w-sm space-y-5 rounded-lg border border-line bg-surface p-6"
        aria-busy="true"
        aria-label="Loading"
      >
        <div className="sc-skel h-8 w-36" />
        <div className="sc-stripe h-1 w-20 rounded-full" />
        <div className="sc-skel h-4 w-52" />
        <div className="sc-skel h-10 w-full" />
        <div className="sc-skel h-10 w-full" />
      </div>
    </div>
  );
}

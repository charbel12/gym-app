import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="w-full max-w-3xl">
        <PageSkeleton />
      </div>
    </div>
  );
}

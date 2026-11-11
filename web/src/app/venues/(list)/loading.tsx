import { Skeleton } from "@/components/ui/skeleton";
import { VenueResultsSkeleton } from "@/features/browse/components/venue-results";

// Lần đầu vào /venues (design venue-browse 4.3): khung trang + 6 thẻ skeleton. Nằm trong route group
// (list) để không bọc /venues/[slug] (trang 404 của chi tiết phải có sẵn trong HTML, không bị Suspense).
export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:py-10">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-6 lg:grid-cols-[240px_1fr] lg:items-start">
        <Skeleton className="h-11 w-full lg:h-96" />
        <VenueResultsSkeleton />
      </div>
    </div>
  );
}

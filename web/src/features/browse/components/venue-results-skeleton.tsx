import { VenueGridSkeleton } from "./venue-card";

// Skeleton vùng kết quả /venues: dòng tóm tắt + 6 thẻ (8 thẻ từ 1280px, đủ 2 hàng 4 cột). Tách khỏi venue-results.tsx (file đó gọi API
// trên server) để client component search-transition.tsx dùng được.
export function VenueResultsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="h-5 w-48 animate-pulse rounded-md bg-muted" aria-hidden="true" />
      <VenueGridSkeleton count={8} desktop={6} />
    </div>
  );
}

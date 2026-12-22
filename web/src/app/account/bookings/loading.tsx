import { PAGE_SPACING } from "@/components/layout/page-header";
import { MyBookingsHeading } from "@/features/my-bookings/components/my-bookings-heading";
import { MyBookingsSkeleton } from "@/features/my-bookings/components/my-bookings-skeleton";

// Skeleton khi /account/bookings đang hỏi API ở server (requireArea). Không có file này thì
// app/account/loading.tsx (skeleton form hồ sơ) hiện thay. Xem cảnh báo trong app/account/loading.tsx.
export default function Loading() {
  return (
    <div className={`mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <MyBookingsHeading />
      <span aria-hidden="true" data-season-deco="tet-loading" className="hidden" />
      <MyBookingsSkeleton />
    </div>
  );
}

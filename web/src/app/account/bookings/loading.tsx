import { MyBookingsHeading } from "@/features/my-bookings/components/my-bookings-heading";
import { MyBookingsSkeleton } from "@/features/my-bookings/components/my-bookings-skeleton";

// Skeleton khi /account/bookings đang hỏi API ở server (requireArea). Không có file này thì
// app/account/loading.tsx (skeleton form hồ sơ) hiện thay. Xem cảnh báo trong app/account/loading.tsx.
export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 lg:py-10">
      <MyBookingsHeading />
      <MyBookingsSkeleton />
    </div>
  );
}

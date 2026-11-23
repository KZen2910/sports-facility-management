import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { AdminBookingsPage } from "@/features/admin-bookings/components/admin-bookings-page";
import { BookingListSkeleton } from "@/features/admin-bookings/components/booking-list";

// Đơn đặt sân (design admin-bookings 4.1). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout /admin;
// requireArea gọi ĐẦU TIÊN (Next render page song song với layout). Bộ lọc, trang, bảng chi tiết
// nằm trên URL; dữ liệu lấy ở trình duyệt qua TanStack Query.

export const metadata: Metadata = { title: "Đơn đặt sân" };

export default async function Page() {
  await requireArea("/admin/bookings");
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
          <h1 className="text-2xl font-semibold tracking-tight">Đơn đặt sân</h1>
          <BookingListSkeleton wide={false} />
        </div>
      }
    >
      <AdminBookingsPage />
    </Suspense>
  );
}

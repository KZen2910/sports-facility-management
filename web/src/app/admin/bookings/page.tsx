import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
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
        <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
          <PageHeader title="Đơn đặt sân" />
          <BookingListSkeleton wide={false} />
        </div>
      }
    >
      <AdminBookingsPage />
    </Suspense>
  );
}

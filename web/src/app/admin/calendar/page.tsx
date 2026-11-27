import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { AdminCalendarPage } from "@/features/admin-bookings/components/admin-calendar-page";
import { ScheduleSkeleton } from "@/features/staff-schedule/components/schedule-skeleton";

// Lịch tổng (design admin-bookings 4.2). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout /admin;
// requireArea gọi ĐẦU TIÊN. Cụm, tuần, ngày, đơn đang mở nằm trên URL; dữ liệu lấy ở trình duyệt.

export const metadata: Metadata = { title: "Lịch tổng" };

export default async function Page() {
  await requireArea("/admin/calendar");
  return (
    <Suspense
      fallback={
        <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
          <PageHeader title="Lịch tổng" />
          <ScheduleSkeleton withPicker />
        </div>
      }
    >
      <AdminCalendarPage />
    </Suspense>
  );
}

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
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
          <h1 className="text-2xl font-semibold tracking-tight">Lịch tổng</h1>
          <ScheduleSkeleton withPicker />
        </div>
      }
    >
      <AdminCalendarPage />
    </Suspense>
  );
}

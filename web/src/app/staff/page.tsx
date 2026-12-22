import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { ScheduleSkeleton } from "@/features/staff-schedule/components/schedule-skeleton";
import { StaffSchedulePage } from "@/features/staff-schedule/components/staff-schedule-page";
import { PAGE_TITLE } from "@/features/staff-schedule/schedule";

// Lịch sân hôm nay (design staff-schedule 4). Riêng tư: layout đặt noindex + AreaGate (Nhân viên,
// Quản lý); requireArea gọi ĐẦU TIÊN (Next render page song song với layout). Nội dung là client
// component: đọc ?venue từ URL, polling 60 giây, check-in.

export const metadata: Metadata = { title: PAGE_TITLE };

export default async function Page() {
  await requireArea("/staff");
  return (
    <Suspense
      fallback={
        <div
          className={`mx-auto flex w-full max-w-[1920px] flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}
        >
          <PageHeader season frame="head-staff" title={PAGE_TITLE} />
          <ScheduleSkeleton withPicker />
        </div>
      }
    >
      <StaffSchedulePage />
    </Suspense>
  );
}

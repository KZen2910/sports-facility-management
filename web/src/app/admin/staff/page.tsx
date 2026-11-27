import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { StaffPage } from "@/features/people/components/staff-page";
import { PeopleListSkeleton } from "@/features/people/components/staff-list";

// Nhân viên (people design 4.1). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout /admin;
// requireArea gọi ĐẦU TIÊN. Bộ lọc, trang nằm trên URL; dữ liệu lấy ở trình duyệt qua TanStack Query.

export const metadata: Metadata = { title: "Nhân viên" };

export default async function Page() {
  await requireArea("/admin/staff");
  return (
    <Suspense
      fallback={
        <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
          <PageHeader title="Nhân viên" />
          <PeopleListSkeleton wide={false} label="Đang tải danh sách nhân viên" />
        </div>
      }
    >
      <StaffPage />
    </Suspense>
  );
}

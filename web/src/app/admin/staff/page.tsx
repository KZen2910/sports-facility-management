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
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
          <h1 className="text-2xl font-semibold tracking-tight">Nhân viên</h1>
          <PeopleListSkeleton wide={false} label="Đang tải danh sách nhân viên" />
        </div>
      }
    >
      <StaffPage />
    </Suspense>
  );
}

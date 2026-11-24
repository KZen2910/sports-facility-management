import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { CustomersPage } from "@/features/people/components/customers-page";
import { PeopleListSkeleton } from "@/features/people/components/staff-list";

// Khách hàng (people design 4.2). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout /admin;
// requireArea gọi ĐẦU TIÊN. Bộ lọc, sắp xếp, trang và bảng chi tiết (`customerId`) nằm trên URL.

export const metadata: Metadata = { title: "Khách hàng" };

export default async function Page() {
  await requireArea("/admin/customers");
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
          <h1 className="text-2xl font-semibold tracking-tight">Khách hàng</h1>
          <PeopleListSkeleton wide={false} label="Đang tải danh sách khách hàng" />
        </div>
      }
    >
      <CustomersPage />
    </Suspense>
  );
}

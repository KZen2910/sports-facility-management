import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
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
        <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
          <PageHeader title="Khách hàng" />
          <PeopleListSkeleton wide={false} label="Đang tải danh sách khách hàng" />
        </div>
      }
    >
      <CustomersPage />
    </Suspense>
  );
}

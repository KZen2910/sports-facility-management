import { PAGE_SPACING } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireArea } from "@/features/auth/server";
import { AdminDashboardPage } from "@/features/admin-dashboard/components/admin-dashboard-page";
import { DashboardTitle } from "@/features/admin-dashboard/components/dashboard-title";

// Trang tổng quan (design admin-dashboard 4.1). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout
// /admin; requireArea gọi ĐẦU TIÊN. Cụm, khoảng nằm trên URL; số liệu lấy ở trình duyệt (4 API riêng).

export const metadata: Metadata = { title: "Tổng quan" };

export default async function Page() {
  await requireArea("/admin");
  return (
    <Suspense fallback={<DashboardFallback />}>
      <AdminDashboardPage />
    </Suspense>
  );
}

function DashboardFallback() {
  // Khớp bố cục thật: h1, thanh công cụ (cụm + khoảng + nút), 3 thẻ doanh thu cao như thẻ có sparkline
  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <div className="flex flex-col gap-3 lg:gap-4">
        <DashboardTitle />
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <Skeleton className="h-16 w-full lg:w-70" />
          <Skeleton className="h-16 w-full lg:w-50" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-55 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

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
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6 lg:gap-6 lg:px-8 lg:py-8">
      <DashboardTitle />
      <Skeleton className="h-11 w-full lg:w-70" />
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-40 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

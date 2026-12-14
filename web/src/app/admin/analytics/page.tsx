import { PAGE_SPACING } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireArea } from "@/features/auth/server";
import { AnalyticsPage } from "@/features/admin-analytics/components/analytics-page";

// Trang Thống kê (design admin-analytics 4). noindex + AreaGate có sẵn ở layout /admin; requireArea
// gọi ĐẦU TIÊN. Bộ lọc nằm trên URL; số liệu lấy ở trình duyệt (5 API riêng).

export const metadata: Metadata = { title: "Thống kê" };

export default async function Page() {
  await requireArea("/admin");
  return (
    <Suspense fallback={<AnalyticsFallback />}>
      <AnalyticsPage />
    </Suspense>
  );
}

function AnalyticsFallback() {
  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <h1 className="type-h1">Thống kê</h1>
      <Skeleton className="h-24 w-full" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

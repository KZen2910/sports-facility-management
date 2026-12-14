import type { ReactNode } from "react";
import { AnalyticsTabs } from "@/features/admin-analytics/components/analytics-tabs";

// Khung chung của /admin/analytics và /admin/analytics/expenses: thanh tab rồi nội dung trang. noindex
// và AreaGate (chỉ Quản lý) có sẵn ở layout /admin.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <AnalyticsTabs />
      {children}
    </>
  );
}

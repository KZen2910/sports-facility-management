import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Tổng quan" };

export default function Page() {
  return (
    <ComingSoon
      title="Tổng quan"
      description="Số liệu tổng quan sẽ có khi làm chức năng thống kê."
    />
  );
}

import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Tổng quan" };

export default async function Page() {
  await requireArea("/admin");
  return (
    <ComingSoon
      title="Tổng quan"
      description="Số liệu tổng quan sẽ có khi làm chức năng thống kê."
    />
  );
}

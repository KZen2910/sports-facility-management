import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Đơn của tôi" };

export default function Page() {
  return (
    <ComingSoon
      title="Đơn của tôi"
      description="Danh sách đơn đặt sân sẽ có khi làm chức năng đặt sân."
    />
  );
}

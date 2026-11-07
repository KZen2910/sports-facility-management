import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Đơn của tôi" };

export default async function Page() {
  await requireArea("/account/bookings");
  return (
    <ComingSoon
      title="Đơn của tôi"
      description="Danh sách đơn đặt sân sẽ có khi làm chức năng đặt sân."
    />
  );
}

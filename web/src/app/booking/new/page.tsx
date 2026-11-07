import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Đặt sân" };

export default async function Page() {
  await requireArea("/booking/new");
  return (
    <ComingSoon title="Đặt sân" description="Màn hình đặt sân sẽ có khi làm chức năng đặt sân." />
  );
}

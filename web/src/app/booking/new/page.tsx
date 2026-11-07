import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Đặt sân" };

export default function Page() {
  return (
    <ComingSoon title="Đặt sân" description="Màn hình đặt sân sẽ có khi làm chức năng đặt sân." />
  );
}

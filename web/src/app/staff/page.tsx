import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Lịch sân hôm nay" };

export default async function Page() {
  await requireArea("/staff");
  return (
    <ComingSoon
      title="Lịch sân hôm nay"
      description="Lịch sân trong ngày và check-in sẽ có khi làm chức năng cho nhân viên."
    />
  );
}

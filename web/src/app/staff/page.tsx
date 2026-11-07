import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Lịch sân hôm nay" };

export default function Page() {
  return (
    <ComingSoon
      title="Lịch sân hôm nay"
      description="Lịch sân trong ngày và check-in sẽ có khi làm chức năng cho nhân viên."
    />
  );
}

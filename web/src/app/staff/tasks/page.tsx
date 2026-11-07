import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Việc của tôi" };

export default function Page() {
  return (
    <ComingSoon
      title="Việc của tôi"
      description="Danh sách công việc được giao sẽ có khi làm chức năng công việc."
    />
  );
}

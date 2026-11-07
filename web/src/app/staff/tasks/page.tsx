import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { requireArea } from "@/features/auth/server";

export const metadata: Metadata = { title: "Việc của tôi" };

export default async function Page() {
  await requireArea("/staff/tasks");
  return (
    <ComingSoon
      title="Việc của tôi"
      description="Danh sách công việc được giao sẽ có khi làm chức năng công việc."
    />
  );
}

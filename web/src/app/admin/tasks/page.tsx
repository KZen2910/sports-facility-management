import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { BoardSkeleton } from "@/features/tasks/components/board-skeleton";
import { PAGE_TITLE } from "@/features/tasks/constants";
import { TasksBoardPage } from "@/features/tasks/components/tasks-board-page";

// Bảng công việc (design tasks 4.1). noindex + AreaGate (chỉ Quản lý) có sẵn ở layout /admin;
// requireArea gọi ĐẦU TIÊN. Bộ lọc và sheet (`?taskId=`) nằm trên URL; dữ liệu lấy ở trình duyệt
// qua TanStack Query (polling 60 giây, kéo thả dnd-kit).

export const metadata: Metadata = { title: PAGE_TITLE };

export default async function Page() {
  await requireArea("/admin/tasks");
  return (
    <Suspense
      fallback={
        <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
          <PageHeader size="lg" title={PAGE_TITLE} />
          <BoardSkeleton />
        </div>
      }
    >
      <TasksBoardPage />
    </Suspense>
  );
}

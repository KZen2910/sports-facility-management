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
        <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-4 px-4 py-6 lg:px-8">
          <h1 className="text-3xl font-bold tracking-tight lg:text-4xl">{PAGE_TITLE}</h1>
          <BoardSkeleton />
        </div>
      }
    >
      <TasksBoardPage />
    </Suspense>
  );
}

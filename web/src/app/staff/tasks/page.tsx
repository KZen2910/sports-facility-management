import type { Metadata } from "next";
import { Suspense } from "react";
import { requireArea } from "@/features/auth/server";
import { CardSkeleton } from "@/features/tasks/components/board-skeleton";
import { ManagerNotice } from "@/features/tasks/components/manager-notice";
import { MyTasksPage } from "@/features/tasks/components/my-tasks-page";
import { MY_TASKS_TITLE } from "@/features/tasks/constants";

// Việc của tôi (design tasks 4.3). Riêng tư: layout /staff đặt noindex + AreaGate (Nhân viên, Quản
// lý); requireArea gọi ĐẦU TIÊN. Quản lý → khung hướng sang /admin/tasks, không gọi API (AC-05.7).

export const metadata: Metadata = { title: MY_TASKS_TITLE };

export default async function Page() {
  const user = await requireArea("/staff/tasks");
  if (user.role === "ADMIN") return <ManagerNotice />;
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
          <h1 className="text-2xl font-semibold tracking-tight">{MY_TASKS_TITLE}</h1>
          <CardSkeleton />
        </div>
      }
    >
      <MyTasksPage />
    </Suspense>
  );
}

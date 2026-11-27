import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MY_TASKS_TITLE } from "../constants";

// Quản lý mở /staff/tasks (AC-05.7): không gọi API (API trả 403 cho Quản lý), chỉ hướng sang bảng.

export function ManagerNotice() {
  return (
    <div className={`mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <PageHeader title={MY_TASKS_TITLE} />
      <EmptyState
        illustration="tasks"
        title="Quản lý không được giao việc"
        description="Trang này dành cho nhân viên. Giao và theo dõi công việc trên bảng công việc."
        action={
          <Link href="/admin/tasks" className={cn(buttonVariants(), "h-11")}>
            Mở bảng công việc
          </Link>
        }
      />
    </div>
  );
}

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MY_TASKS_TITLE } from "../constants";

// Quản lý mở /staff/tasks (AC-05.7): không gọi API (API trả 403 cho Quản lý), chỉ hướng sang bảng.

export function ManagerNotice() {
  return (
    <div className={`mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <PageHeader title={MY_TASKS_TITLE} />
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
        <ClipboardList className="size-10 text-muted-foreground" aria-hidden="true" />
        <p className="font-medium">Quản lý không được giao việc</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          Trang này dành cho nhân viên. Giao và theo dõi công việc trên bảng công việc.
        </p>
        <Link href="/admin/tasks" className={cn(buttonVariants(), "h-11")}>
          Mở bảng công việc
        </Link>
      </div>
    </div>
  );
}

"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { EyeOff, Loader2, RefreshCw, Undo2 } from "lucide-react";
import { shortName, toast } from "@/lib/toast";
import { EmptyState } from "@/components/feedback/empty-state";
import { SectionError } from "@/components/feedback/section-error";
import { Button } from "@/components/ui/button";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { cn } from "@/lib/utils";
import { STAFF_TASKS_KEY, useMyTasks, useStaffMutating, useTransitionTask } from "../api";
import { MY_TASKS_TITLE } from "../constants";
import {
  MY_TASKS_LOAD_ERROR_TITLE,
  isForbidden,
  readErrorMessage,
  staffWriteOutcome,
} from "../errors";
import { COLUMN_LABELS, STAFF_STATUSES, type StaffTaskStatus, type TaskView } from "../types";
import { CardSkeleton } from "./board-skeleton";
import { AttachmentLine } from "./task-bits";
import { DueLine } from "./task-card";
import { DESCRIPTION_HIDDEN_MESSAGE } from "./task-form";
import { useTaskWriteOutcome } from "./use-task-write-outcome";
import { tourAttr } from "@/features/guided-tours/tour-attr";

// /staff/tasks (design 4.3, US-05, AC-05.*): 3 nhóm Đã giao / Đang làm / Xong (7 ngày), mỗi việc có
// nút chính (Bắt đầu / Hoàn thành) và "Hoàn tác" (một bước, BR-02). Bấm → khoá nút tới khi có kết
// quả (một request). 404 / 409 → một câu "Công việc đã thay đổi hoặc không còn giao cho bạn" + tải
// lại (TL-5). Polling 60 giây, dừng khi đang gửi (BR-13). Mô tả là văn bản thuần, giữ xuống dòng;
// mô tả bị ẩn với tài khoản demo (M-3) → câu thay thế. Nhóm Xong tối đa 50 việc mới nhất (M-1).

const GROUP_TITLES: Record<StaffTaskStatus, string> = {
  ASSIGNED: COLUMN_LABELS.ASSIGNED,
  IN_PROGRESS: COLUMN_LABELS.IN_PROGRESS,
  DONE: "Xong (7 ngày)",
};

type Action = { label: string; to: StaffTaskStatus; undo?: boolean };

/** Nút của từng nhóm: nút chính đi tiến, "Hoàn tác" lùi một bước. */
export function actionsFor(status: TaskView["status"]): Action[] {
  switch (status) {
    case "ASSIGNED":
      return [{ label: "Bắt đầu", to: "IN_PROGRESS" }];
    case "IN_PROGRESS":
      return [
        { label: "Hoàn thành", to: "DONE" },
        { label: "Hoàn tác", to: "ASSIGNED", undo: true },
      ];
    case "DONE":
      return [{ label: "Hoàn tác", to: "IN_PROGRESS", undo: true }];
    default:
      return [];
  }
}

// Câu theo nhãn nút: "Bắt đầu" → "Đã bắt đầu …", "Hoàn thành" → "Đã hoàn thành …", "Hoàn tác" → "Đã hoàn tác …"
const successMessage = (to: StaffTaskStatus, undo: boolean, title: string): string => {
  const name = `"${shortName(title)}"`;
  if (undo) return `Đã hoàn tác việc ${name}, về ${to === "ASSIGNED" ? "Đã giao" : "Đang làm"}`;
  return to === "DONE" ? `Đã hoàn thành việc ${name}` : `Đã bắt đầu việc ${name}`;
};

export function MyTasksPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutating = useStaffMutating();
  const query = useMyTasks(mutating);
  const { data, error, isError, isPending, isFetching, refetch } = query;
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isForbidden(isError ? error : null);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);
  const now = useServerNow(data?.meta.serverTime, query.dataUpdatedAt);

  const handleOutcome = useTaskWriteOutcome();
  const transition = useTransitionTask();
  const [busyId, setBusyId] = useState<number | null>(null);
  const lockRef = useRef(false);

  const run = (task: TaskView, to: StaffTaskStatus, undo: boolean) => {
    // Cờ đồng bộ: double-click chỉ gửi một request
    if (lockRef.current) return;
    lockRef.current = true;
    setBusyId(task.id);
    transition.mutate(
      { task, status: to },
      {
        onSuccess: () => toast.success(successMessage(to, undo, task.title)),
        onError: (err) => {
          const message = handleOutcome(staffWriteOutcome(err), {
            onStale: () => void queryClient.invalidateQueries({ queryKey: STAFF_TASKS_KEY }),
          });
          if (message) toast.error(message);
        },
        onSettled: () => {
          lockRef.current = false;
          setBusyId(null);
        },
      },
    );
  };

  let body;
  if (isPending || authRedirect || forbidden) {
    body = (
      <div role="status" aria-label="Đang tải việc của tôi" className="flex flex-col gap-3">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  } else if (!data) {
    body = (
      <SectionError
        title={MY_TASKS_LOAD_ERROR_TITLE}
        message={readErrorMessage(error)}
        onRetry={() => void refetch()}
      />
    );
  } else if (STAFF_STATUSES.every((s) => data.data[s].length === 0) && data.data.doneTotal === 0) {
    body = (
      <EmptyState
        season="gift"
        illustration="tasks"
        title="Bạn chưa có việc nào được giao"
        description="Khi Quản lý giao việc, việc sẽ hiện ở đây. Bấm Làm mới để kiểm tra."
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-6">
        {STAFF_STATUSES.map((status) => {
          const list = data.data[status];
          const headingId = `my-tasks-${status}`;
          const total =
            status === "DONE" ? Math.max(data.data.doneTotal, list.length) : list.length;
          const hidden = total - list.length;
          return (
            <section
              key={status}
              {...tourAttr("my-task-group")}
              aria-labelledby={headingId}
              className="flex flex-col gap-3"
            >
              <h2 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
                {GROUP_TITLES[status]}
                <span className="rounded-full border px-2 text-xs leading-5 font-medium text-muted-foreground">
                  <span className="sr-only">Số việc: </span>
                  {total}
                </span>
              </h2>
              {list.length === 0 ? (
                <p className="text-sm text-muted-foreground">Không có việc.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {list.map((task) => (
                    <li key={task.id}>
                      <MyTaskItem
                        task={task}
                        now={now}
                        busy={busyId === task.id}
                        disabled={busyId !== null}
                        onAction={(to, undo) => run(task, to, undo)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {hidden > 0 && (
                <p className="text-sm text-muted-foreground">
                  Đang hiện {list.length} việc xong gần nhất, còn {hidden} việc.
                </p>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 ${PAGE_SPACING}`}>
      <PageHeader
        season
        frame="head-tasks"
        title={MY_TASKS_TITLE}
        actions={
          <Button
            type="button"
            variant="outline"
            className="h-11"
            aria-busy={isFetching && !isPending}
            onClick={() => void refetch()}
          >
            <RefreshCw
              className={cn(isFetching && !isPending && "animate-spin")}
              aria-hidden="true"
            />
            Làm mới
          </Button>
        }
      />
      {body}
    </div>
  );
}

function MyTaskItem({
  task,
  now,
  busy,
  disabled,
  onAction,
}: {
  task: TaskView;
  now: number | null;
  busy: boolean;
  disabled: boolean;
  onAction: (to: StaffTaskStatus, undo: boolean) => void;
}) {
  const headingId = `my-task-${task.id}`;
  return (
    <article
      aria-labelledby={headingId}
      aria-busy={busy || undefined}
      className="flex flex-col gap-3 rounded-xl border bg-background p-4"
    >
      <h3 id={headingId} className="font-medium break-words">
        {task.title}
      </h3>
      {task.descriptionHidden ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <EyeOff className="size-4 shrink-0" aria-hidden="true" />
          {DESCRIPTION_HIDDEN_MESSAGE}
        </p>
      ) : (
        task.description && (
          <p className="text-sm break-words whitespace-pre-line text-foreground/80">
            {task.description}
          </p>
        )
      )}
      <AttachmentLine attachment={task.attachment} />
      <DueLine task={task} now={now} />
      <div className="flex flex-wrap gap-2">
        {actionsFor(task.status).map((action) => (
          <Button
            key={action.to}
            type="button"
            {...tourAttr(
              action.undo
                ? "my-task-undo"
                : action.to === "DONE"
                  ? "my-task-done"
                  : "my-task-start",
            )}
            variant={action.undo ? "outline" : "default"}
            className="h-11 min-w-28"
            disabled={disabled}
            aria-busy={busy}
            onClick={() => onAction(action.to, action.undo ?? false)}
          >
            {busy && !action.undo && <Loader2 className="animate-spin" aria-hidden="true" />}
            {action.undo && <Undo2 aria-hidden="true" />}
            {action.label}
          </Button>
        ))}
      </div>
    </article>
  );
}

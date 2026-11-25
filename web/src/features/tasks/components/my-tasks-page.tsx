"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Loader2, RefreshCw, Undo2 } from "lucide-react";
import { toast } from "sonner";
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
  loginHref,
  readErrorMessage,
  staffWriteOutcome,
} from "../errors";
import { COLUMN_LABELS, STAFF_STATUSES, type StaffTaskStatus, type TaskView } from "../types";
import { CardSkeleton } from "./board-skeleton";
import { AttachmentLine } from "./task-bits";
import { DueLine } from "./task-card";

// /staff/tasks (design 4.3, US-05, AC-05.*): 3 nhóm Đã giao / Đang làm / Xong (7 ngày), mỗi việc có
// nút chính (Bắt đầu / Hoàn thành) và "Hoàn tác" (một bước, BR-02). Bấm → khoá nút tới khi có kết
// quả (một request). 404 / 409 → một câu "Công việc đã thay đổi hoặc không còn giao cho bạn" + tải
// lại (TL-5). Polling 60 giây, dừng khi đang gửi (BR-13). Mô tả là văn bản thuần, giữ xuống dòng.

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

const SUCCESS: Record<StaffTaskStatus, string> = {
  ASSIGNED: "Đã chuyển về Đã giao",
  IN_PROGRESS: "Đã chuyển sang Đang làm",
  DONE: "Đã hoàn thành công việc",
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

  const transition = useTransitionTask();
  const [busyId, setBusyId] = useState<number | null>(null);
  const lockRef = useRef(false);

  const run = (task: TaskView, to: StaffTaskStatus) => {
    // Cờ đồng bộ: double-click chỉ gửi một request
    if (lockRef.current) return;
    lockRef.current = true;
    setBusyId(task.id);
    transition.mutate(
      { task, status: to },
      {
        onSuccess: () => toast.success(SUCCESS[to]),
        onError: (err) => {
          const outcome = staffWriteOutcome(err);
          if (outcome.kind === "login") router.push(loginHref());
          else if (outcome.kind === "forbidden") router.refresh();
          else {
            toast.error(outcome.message);
            if (outcome.kind === "stale") {
              void queryClient.invalidateQueries({ queryKey: STAFF_TASKS_KEY });
            }
          }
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
  } else if (STAFF_STATUSES.every((s) => data.data[s].length === 0)) {
    body = (
      <EmptyState
        icon={<ClipboardList aria-hidden="true" />}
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
          return (
            <section key={status} aria-labelledby={headingId} className="flex flex-col gap-3">
              <h2 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
                {GROUP_TITLES[status]}
                <span className="rounded-full border px-2 text-xs leading-5 font-medium text-neutral-600">
                  <span className="sr-only">Số việc: </span>
                  {list.length}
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
                        onAction={(to) => run(task, to)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-6 lg:py-8">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-2xl font-semibold tracking-tight">{MY_TASKS_TITLE}</h1>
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
      </div>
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
  onAction: (to: StaffTaskStatus) => void;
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
      {task.description && (
        <p className="text-sm break-words whitespace-pre-line text-neutral-700">
          {task.description}
        </p>
      )}
      <AttachmentLine attachment={task.attachment} />
      <DueLine task={task} now={now} />
      <div className="flex flex-wrap gap-2">
        {actionsFor(task.status).map((action) => (
          <Button
            key={action.to}
            type="button"
            variant={action.undo ? "outline" : "default"}
            className="h-11 min-w-28"
            disabled={disabled}
            aria-busy={busy}
            onClick={() => onAction(action.to)}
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

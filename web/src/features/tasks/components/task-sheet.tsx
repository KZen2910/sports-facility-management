"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { SectionError } from "@/components/feedback/section-error";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { refreshTasks, useTask } from "../api";
import {
  NOT_FOUND_MESSAGE,
  TASK_LOAD_ERROR_TITLE,
  isTaskNotFound,
  readErrorMessage,
} from "../errors";
import type { VenueOption } from "./board-toolbar";
import { TaskForm } from "./task-form";

// Sheet tạo / sửa / xoá việc (design 4.1, ui-design `sheet-sua`, AC-02.*, AC-03.1, TC-160).
// Điện thoại: từ đáy, toàn màn hình; từ 768px: bên phải rộng 480. Sửa → form lấy dữ liệu từ
// GET /:id (thẻ bảng không có mô tả – L-5). Đóng khi còn thay đổi chưa lưu → hỏi xác nhận; tải lại /
// đóng tab → hộp thoại của trình duyệt. Lưu xong → xoá cờ thay đổi + đóng hộp hỏi rồi mới đóng sheet
// (BUG-04).

export type SheetState = { mode: "create" } | { mode: "edit"; taskId: number } | null;

type Props = {
  state: SheetState;
  /** Tiêu đề thẻ trên bảng (hiện trong lúc tải chi tiết). */
  boardTitle?: string;
  /** Giờ máy chủ ước tính (ms) để kiểm hạn; null = chưa có (dùng đồng hồ máy). */
  now: number | null;
  venues: readonly VenueOption[];
  onClose: () => void;
};

export function TaskSheet({ state, boardTitle, now, venues, onClose }: Props) {
  const wide = useMediaQuery("(min-width: 768px)");
  const [discardOpen, setDiscardOpen] = useState(false);
  const dirtyRef = useRef(false);
  // Giữ trạng thái cuối để nội dung không biến mất trong lúc sheet trượt ra
  const [shown, setShown] = useState(state);
  if (state !== null && state !== shown) setShown(state);

  const requestClose = () => {
    if (dirtyRef.current) setDiscardOpen(true);
    else onClose();
  };

  /** Đóng không hỏi: lưu / xoá xong, bỏ thay đổi, lỗi buộc đóng. */
  const finish = () => {
    dirtyRef.current = false;
    setDiscardOpen(false);
    onClose();
  };

  const common = { now, venues, dirtyRef, onFinish: finish, onCancel: requestClose };

  return (
    <>
      <Sheet open={state !== null} onOpenChange={(open) => !open && requestClose()}>
        <SheetContent
          side={wide ? "right" : "bottom"}
          className="h-[100dvh] gap-0 p-0 data-[side=bottom]:h-[100dvh] data-[side=right]:w-full data-[side=right]:sm:max-w-[480px]"
          onInteractOutside={(event) => {
            // Bấm ra ngoài khi đang có thay đổi: hỏi, không đóng ngay
            if (dirtyRef.current) {
              event.preventDefault();
              setDiscardOpen(true);
            }
          }}
        >
          {shown?.mode === "edit" ? (
            <EditTask
              key={`edit-${shown.taskId}`}
              taskId={shown.taskId}
              boardTitle={state?.mode === "edit" ? boardTitle : undefined}
              {...common}
            />
          ) : shown?.mode === "create" ? (
            <TaskForm key="create" task={null} {...common} />
          ) : null}
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        // Sheet đã đóng (vd lưu xong trong lúc hộp đang mở) → không còn gì để bỏ
        open={discardOpen && state !== null}
        onOpenChange={setDiscardOpen}
        title="Bỏ thay đổi chưa lưu?"
        description="Những gì bạn vừa nhập sẽ mất."
        confirmLabel="Bỏ thay đổi"
        cancelLabel="Tiếp tục sửa"
        destructive
        onConfirm={finish}
      />
    </>
  );
}

type EditProps = {
  taskId: number;
  boardTitle?: string;
  now: number | null;
  venues: readonly VenueOption[];
  dirtyRef: React.RefObject<boolean>;
  onFinish: () => void;
  onCancel: () => void;
};

function EditTask({ taskId, boardTitle, ...rest }: EditProps) {
  const queryClient = useQueryClient();
  const query = useTask(taskId);
  const notFound = query.isError && isTaskNotFound(query.error);

  // `?taskId=` của việc đã xoá (TC-178): báo MỘT lần, đóng sheet, tải lại bảng (không gọi lại chi
  // tiết – BUG-01). `onFinish` đổi theo URL nên đọc qua effect event, không làm effect chạy lại.
  const reportedRef = useRef(false);
  const reportNotFound = useEffectEvent(() => {
    toast.error(NOT_FOUND_MESSAGE);
    void refreshTasks(queryClient);
    rest.onFinish();
  });
  useEffect(() => {
    if (!notFound || reportedRef.current) return;
    reportedRef.current = true;
    reportNotFound();
  }, [notFound]);

  if (query.data) return <TaskForm key={query.data.id} task={query.data} {...rest} />;

  return (
    <div className="flex flex-col gap-4 p-4">
      <SheetHeader className="p-0 pr-12">
        <SheetTitle className="text-lg font-semibold">Sửa công việc</SheetTitle>
        <SheetDescription>{boardTitle ?? "Đang tải công việc"}</SheetDescription>
      </SheetHeader>
      {query.isError && !notFound ? (
        <SectionError
          title={TASK_LOAD_ERROR_TITLE}
          message={readErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true" data-testid="task-sheet-skeleton">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

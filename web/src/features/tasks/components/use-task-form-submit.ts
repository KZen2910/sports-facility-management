"use client";

import { useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { shortName, toast } from "@/lib/toast";
import { isApiError } from "@/lib/api";
import { parseFieldErrors } from "@/lib/form-errors";
import { toCreateBody, type TaskContent, type TaskFormValues } from "@/lib/validation/tasks";
import { useCreateTask, useDeleteTask, useUpdateTask } from "../api";
import { TASK_ERROR_MESSAGES, adminWriteOutcome } from "../errors";
import { updateBodyOf } from "../form-values";
import type { TaskView } from "../types";
import { useTaskWriteOutcome } from "./use-task-write-outcome";

// Lưu / xoá của sheet tạo / sửa (design 4.1, F-4, F-5). Sửa → chỉ gửi `version` + trường đã đổi
// (Q-QA-03; mô tả bị ẩn với demo không bao giờ gửi – M-3). Lỗi 400 / 422 theo trường gắn dưới ô; lỗi
// khác hiện trong sheet; 404 / 409 / 403 vai trò → đóng sheet. Đóng sheet luôn qua `onFinish` (xoá cờ
// "có thay đổi" TRƯỚC khi đóng – BUG-04).

const API_FIELDS = ["title", "description", "courtId", "bookingId", "dueAt", "assigneeId"] as const;
type ApiField = (typeof API_FIELDS)[number];
const FORM_FIELD: Record<ApiField, keyof TaskFormValues> = {
  title: "title",
  description: "description",
  courtId: "courtId",
  bookingId: "bookingId",
  dueAt: "dueDate",
  assigneeId: "assigneeId",
};
/** Mã 422 gắn vào một ô. */
const CODE_FIELD: Partial<Record<string, keyof TaskFormValues>> = {
  TASK_COURT_NOT_FOUND: "courtId",
  TASK_COURT_INACTIVE: "courtId",
  TASK_BOOKING_NOT_FOUND: "bookingId",
  TASK_BOOKING_CANCELLED: "bookingId",
  TASK_ASSIGNEE_INVALID: "assigneeId",
};

export type TaskFieldError = { field: keyof TaskFormValues; message: string };

/** Lỗi theo ô của một lỗi ghi: 422 sân / đơn / người làm, 400 `details`. Không có → []. */
export function taskFieldErrors(error: unknown): TaskFieldError[] {
  if (!isApiError(error)) return [];
  const field = CODE_FIELD[error.code];
  const message = TASK_ERROR_MESSAGES[error.code];
  if (field && message) return [{ field, message }];
  if (error.code !== "BAD_REQUEST") return [];
  return parseFieldErrors(error.details, API_FIELDS).map(({ field: f, message: m }) => ({
    field: FORM_FIELD[f],
    message: m,
  }));
}

type Options = {
  task: TaskView | null;
  form: UseFormReturn<TaskFormValues, unknown, TaskContent>;
  /** Đóng sheet (sau khi lưu / xoá xong, không có gì đổi, hoặc lỗi buộc đóng). */
  onFinish: () => void;
};

export function useTaskFormSubmit({ task, form, onFinish }: Options) {
  const create = useCreateTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const handleOutcome = useTaskWriteOutcome();
  const [banner, setBanner] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const lockRef = useRef(false);
  const pending = create.isPending || update.isPending;

  const closeOnError = () => {
    setDeleteOpen(false);
    onFinish();
  };

  const handleWriteError = (error: unknown, inDialog = false) => {
    const message = handleOutcome(adminWriteOutcome(error), {
      onStale: closeOnError,
      onForbidden: closeOnError,
    });
    if (message === null) return;
    if (inDialog) {
      setDeleteError(message);
      return;
    }
    const fieldErrors = taskFieldErrors(error);
    if (fieldErrors.length > 0) {
      fieldErrors.forEach(({ field, message: m }, i) =>
        form.setError(field, { message: m }, { shouldFocus: i === 0 }),
      );
      setBanner(null);
      return;
    }
    setBanner(message);
  };

  const saved = (message: string) => {
    lockRef.current = false;
    // Form không còn "có thay đổi" trước khi đóng: không hỏi "Bỏ thay đổi chưa lưu?" (BUG-04)
    form.reset(form.getValues());
    toast.success(message);
    onFinish();
  };
  const failed = (error: unknown) => {
    lockRef.current = false;
    handleWriteError(error);
  };

  const onSubmit = (content: TaskContent) => {
    if (lockRef.current || pending) return;
    setBanner(null);
    if (!task) {
      lockRef.current = true;
      create.mutate(toCreateBody(content), {
        onSuccess: () => saved(`Đã thêm việc "${shortName(content.title)}"`),
        onError: failed,
      });
      return;
    }
    const body = updateBodyOf(task, content);
    if (body === null) {
      onFinish();
      return;
    }
    lockRef.current = true;
    update.mutate(
      { id: task.id, body },
      {
        onSuccess: () => saved(`Đã lưu thay đổi việc "${shortName(content.title)}"`),
        onError: failed,
      },
    );
  };

  const confirmDelete = () => {
    if (!task || remove.isPending) return;
    setDeleteError(null);
    remove.mutate(
      { id: task.id, version: task.version },
      {
        onSuccess: () => {
          setDeleteOpen(false);
          toast.success(`Đã xoá việc "${shortName(task.title)}"`);
          onFinish();
        },
        onError: (error) => handleWriteError(error, true),
      },
    );
  };

  return {
    submit: (event: React.FormEvent<HTMLFormElement>) => form.handleSubmit(onSubmit)(event),
    pending,
    banner,
    openDelete: () => {
      setDeleteError(null);
      setDeleteOpen(true);
    },
    deleteDialog: {
      open: deleteOpen,
      onOpenChange: setDeleteOpen,
      pending: remove.isPending,
      error: deleteError,
      onConfirm: confirmDelete,
    },
  };
}

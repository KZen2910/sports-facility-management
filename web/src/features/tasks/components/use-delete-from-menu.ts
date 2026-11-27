"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { shortName, toast } from "@/lib/toast";
import { refreshTasks, useDeleteTask } from "../api";
import { adminWriteOutcome } from "../errors";
import type { BoardTaskView } from "../types";
import { menuTriggerId } from "./task-actions-menu";
import { useTaskWriteOutcome } from "./use-task-write-outcome";

// "Xoá" trong menu "⋯" của thẻ (AC-02.6): hộp xác nhận → DELETE ?version=; lỗi giữ hộp mở kèm câu
// lỗi (404 / 409 → đóng + toast + tải lại). Hộp đóng → focus về nút "⋯" của thẻ nếu thẻ còn (F-14).

export function useDeleteFromMenu() {
  const queryClient = useQueryClient();
  const handleOutcome = useTaskWriteOutcome();
  const remove = useDeleteTask();
  const [deleting, setDeleting] = useState<BoardTaskView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const focusRef = useRef<number | null>(null);

  const confirm = () => {
    if (!deleting) return;
    setError(null);
    remove.mutate(
      { id: deleting.id, version: deleting.version },
      {
        onSuccess: () => {
          toast.success(`Đã xoá việc "${shortName(deleting.title)}"`);
          setDeleting(null);
        },
        onError: (err) => {
          const message = handleOutcome(adminWriteOutcome(err), {
            onStale: () => void refreshTasks(queryClient),
          });
          if (message) setError(message);
          else setDeleting(null);
        },
      },
    );
  };

  return {
    open: (task: BoardTaskView) => {
      setError(null);
      focusRef.current = task.id;
      setDeleting(task);
    },
    isOpen: deleting !== null,
    dialog: {
      open: deleting !== null,
      onOpenChange: (open: boolean) => {
        if (!open) setDeleting(null);
      },
      pending: remove.isPending,
      error,
      onConfirm: confirm,
      onCloseAutoFocus: (event: Event) => {
        const id = focusRef.current;
        const trigger = id ? document.getElementById(menuTriggerId(id)) : null;
        if (trigger) {
          event.preventDefault();
          trigger.focus();
        }
      },
    },
  };
}

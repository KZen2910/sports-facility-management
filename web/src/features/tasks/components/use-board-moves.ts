"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { refreshTasks, useMoveTask, usePendingMoveIds, type MoveVariables } from "../api";
import { currentAfterId, locate } from "../board-order";
import { FILTER_REORDER_MESSAGE, adminWriteOutcome } from "../errors";
import type { BoardResponse, BoardTaskView, Ref, TaskStatus } from "../types";
import type { PickRequest } from "./pick-assignee-dialog";
import { useTaskWriteOutcome } from "./use-task-write-outcome";

// Di chuyển thẻ trên bảng bằng kéo thả và menu "⋯" (design 4.2, AC-04.*): luật chung, hộp chọn người
// làm, hộp "Chuyển về Mới", gửi move lạc quan; lỗi → thẻ về chỗ cũ + toast (404 / 409 → tải lại).

type ConfirmNew = { task: BoardTaskView; afterId: number | null };

type Options = {
  filtered: boolean;
  /** Query key của bảng đang hiện (nơi cập nhật lạc quan). */
  boardKey: readonly unknown[];
};

export function useBoardMoves({ filtered, boardKey }: Options) {
  const queryClient = useQueryClient();
  const handleOutcome = useTaskWriteOutcome();
  const move = useMoveTask(boardKey);
  const pendingIds = usePendingMoveIds();
  const [pick, setPick] = useState<PickRequest | null>(null);
  const [confirmNew, setConfirmNew] = useState<ConfirmNew | null>(null);

  const sendMove = (variables: MoveVariables) => {
    if (pendingIds.has(variables.task.id)) return;
    move.mutate(variables, {
      onError: (err) => {
        const message = handleOutcome(adminWriteOutcome(err), {
          onStale: () => void refreshTasks(queryClient),
        });
        if (message) toast.error(message);
      },
    });
  };

  /**
   * Luật chung của kéo thả và menu (design 4.2): Xong → Xong / chỗ cũ → không gửi; đang lọc mà cùng
   * cột → báo bỏ lọc; đang lọc khác cột → đầu cột; rời Mới khi chưa giao → hộp chọn người; về Mới khi
   * có người → hộp xác nhận.
   */
  const requestMove = (task: BoardTaskView, status: TaskStatus, afterId: number | null) => {
    // Bảng của bộ lọc đang hiện, đọc lúc thao tác (trang gọi hook này trước khi có dữ liệu bảng)
    const board = queryClient.getQueryData<BoardResponse>(boardKey)?.data;
    if (!board || pendingIds.has(task.id)) return;
    const from = locate(board.columns, task.id)?.status ?? task.status;
    if (from === "DONE" && status === "DONE") return;
    if (from === status) {
      if (filtered) {
        toast.info(FILTER_REORDER_MESSAGE);
        return;
      }
      if (afterId === currentAfterId(board.columns, task.id)) return;
    }
    const target = filtered ? null : afterId;
    if (from === "NEW" && status !== "NEW" && task.assignee === null) {
      setPick({ task, status, afterId: target });
      return;
    }
    if (status === "NEW" && task.assignee !== null) {
      setConfirmNew({ task, afterId: target });
      return;
    }
    sendMove({ task, status, afterId: target });
  };

  return {
    requestMove,
    pendingIds,
    /** Hộp chọn người / về Mới đang mở (tạm dừng polling). */
    dialogOpen: pick !== null || confirmNew !== null,
    pickDialog: {
      request: pick,
      onCancel: () => setPick(null),
      onConfirm: (request: PickRequest, assignee: Ref) => {
        setPick(null);
        sendMove({ ...request, assignee });
      },
    },
    confirmNewDialog: {
      open: confirmNew !== null,
      onOpenChange: (open: boolean) => {
        if (!open) setConfirmNew(null);
      },
      onConfirm: () => {
        if (confirmNew) {
          sendMove({ task: confirmNew.task, status: "NEW", afterId: confirmNew.afterId });
        }
        setConfirmNew(null);
      },
    },
  };
}

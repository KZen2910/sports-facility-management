"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { SectionError } from "@/components/feedback/section-error";
import { FormAlert } from "@/components/form/form-alert";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { useVenueList } from "@/features/venues/api";
import { pushUrl, replaceUrl } from "@/lib/url-history";
import { DONE_LIMIT_DEFAULT, DONE_LIMIT_MAX, DONE_LIMIT_STEP } from "@/lib/validation/tasks";
import {
  ADMIN_TASKS_KEY,
  boardKey,
  useAssignees,
  useBoard,
  useBoardMutating,
  useDeleteTask,
  useMoveTask,
  usePendingMoveIds,
  type MoveVariables,
} from "../api";
import { currentAfterId, findTask, locate, moveDownAfterId, moveUpAfterId } from "../board-order";
import {
  BOARD_LOAD_ERROR_HINT,
  BOARD_LOAD_ERROR_TITLE,
  FILTER_REORDER_MESSAGE,
  adminWriteOutcome,
  isForbidden,
  loginHref,
} from "../errors";
import {
  boardHref,
  hasFilters,
  parseBoardFilters,
  readTaskId,
  type BoardFilters,
} from "../search-params";
import type { Ref, TaskStatus, TaskView } from "../types";
import { BoardColumns } from "./board-columns";
import { BoardSkeleton } from "./board-skeleton";
import { BoardToolbar } from "./board-toolbar";
import { PickAssigneeDialog, type PickRequest } from "./pick-assignee-dialog";
import { menuTriggerId, type TaskMenuAction } from "./task-actions-menu";
import { TaskSheet, type SheetState } from "./task-sheet";

// /admin/tasks phía trình duyệt (design 4.1, 4.2, US-01..US-04). URL là nguồn của bộ lọc và sheet
// (`?taskId=`); "Xem thêm" (doneLimit) giữ trong state. Polling 60 giây tạm dừng khi đang kéo, khi
// sheet / hộp thoại mở và khi còn thao tác ghi (BR-13). Kéo thả / menu "⋯" → cập nhật lạc quan,
// lỗi → thẻ về chỗ cũ + toast; 404 / 409 → tải lại bảng (AC-04.7, AC-04.8). Quyền thật kiểm ở API:
// 401 → /login?next=<URL hiện tại>, 403 → refresh để AreaGate hiện "Không có quyền".

type ConfirmNew = { task: TaskView; afterId: number | null };

export function TasksBoardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const filters = parseBoardFilters(searchParams);
  const taskId = readTaskId(searchParams);
  const filtered = hasFilters(filters);
  const filterKey = boardHref(filters);

  // "Xem thêm" theo từng bộ lọc: đổi lọc → về 20
  const [more, setMore] = useState<{ key: string; limit: number }>({
    key: filterKey,
    limit: DONE_LIMIT_DEFAULT,
  });
  const doneLimit = more.key === filterKey ? more.limit : DONE_LIMIT_DEFAULT;

  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [pick, setPick] = useState<PickRequest | null>(null);
  const [confirmNew, setConfirmNew] = useState<ConfirmNew | null>(null);
  const [deleting, setDeleting] = useState<TaskView | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Thẻ vừa mở hộp xoá từ menu: trả focus về nút "⋯" của nó khi hộp đóng (nếu thẻ còn)
  const deleteFocusRef = useRef<number | null>(null);
  const mutating = useBoardMutating();

  const sheet: SheetState = creating
    ? { mode: "create" }
    : taskId !== null
      ? { mode: "edit", taskId }
      : null;
  const paused =
    dragging ||
    sheet !== null ||
    filterSheetOpen ||
    pick !== null ||
    confirmNew !== null ||
    deleting !== null ||
    mutating;

  const query = useBoard(filters, doneLimit, paused);
  const { data, error, isError, isPending, isFetching, isPlaceholderData, refetch } = query;
  const authRedirect = useAuthRedirect(isError ? error : null);
  const forbidden = isForbidden(isError ? error : null);
  useEffect(() => {
    if (forbidden) router.refresh();
  }, [forbidden, router]);

  const serverNow = useServerNow(data?.meta.serverTime, query.dataUpdatedAt);
  const venuesQuery = useVenueList({ q: "", status: "all", page: 1, pageSize: 50 });
  const venues = useMemo(
    () =>
      (venuesQuery.data?.data ?? []).map((v) => ({ id: v.id, name: v.name, isActive: v.isActive })),
    [venuesQuery.data],
  );
  const assignees = useAssignees(null);

  const key = boardKey(filters, doneLimit);
  const move = useMoveTask(key);
  const pendingIds = usePendingMoveIds();
  const remove = useDeleteTask();

  const board = data?.data;

  // ----- Xử lý lỗi ghi chung (kéo, menu, xoá) -----
  const handleWriteError = useCallback(
    (err: unknown): string | null => {
      const outcome = adminWriteOutcome(err);
      switch (outcome.kind) {
        case "login":
          router.push(loginHref());
          return null;
        case "forbidden":
          router.refresh();
          return null;
        case "stale":
          toast.error(outcome.message);
          void queryClient.invalidateQueries({ queryKey: ADMIN_TASKS_KEY });
          return null;
        case "inline":
          return outcome.message;
      }
    },
    [queryClient, router],
  );

  const sendMove = (variables: MoveVariables) => {
    if (pendingIds.has(variables.task.id)) return;
    move.mutate(variables, {
      onError: (err) => {
        const message = handleWriteError(err);
        if (message) toast.error(message);
      },
    });
  };

  /**
   * Luật chung của kéo thả và menu (design 4.2): Xong → Xong / chỗ cũ → không gửi; đang lọc mà cùng
   * cột → báo bỏ lọc; đang lọc khác cột → đầu cột; rời Mới khi chưa giao → hộp chọn người; về Mới khi
   * có người → hộp xác nhận.
   */
  const requestMove = (task: TaskView, status: TaskStatus, afterId: number | null) => {
    if (!board) return;
    if (pendingIds.has(task.id)) return;
    const at = locate(board.columns, task.id);
    const from = at?.status ?? task.status;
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

  const openTask = (task: TaskView) => replaceUrl(boardHref(filters, task.id));
  const closeSheet = useCallback(() => {
    setCreating(false);
    if (taskId !== null) replaceUrl(boardHref(filters));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId, filterKey]);

  const onMenu = (task: TaskView, action: TaskMenuAction) => {
    if (!board) return;
    switch (action.kind) {
      case "move":
        // "Chuyển sang…" → đầu cột đích (BR-06)
        requestMove(task, action.status, null);
        return;
      case "up": {
        const afterId = moveUpAfterId(board.columns, task.id);
        if (afterId !== undefined) requestMove(task, task.status, afterId);
        return;
      }
      case "down": {
        const afterId = moveDownAfterId(board.columns, task.id);
        if (afterId !== undefined) requestMove(task, task.status, afterId);
        return;
      }
      case "edit":
        openTask(task);
        return;
      case "delete":
        setDeleteError(null);
        deleteFocusRef.current = task.id;
        setDeleting(task);
        return;
    }
  };

  const confirmDelete = () => {
    if (!deleting) return;
    setDeleteError(null);
    remove.mutate(
      { id: deleting.id, version: deleting.version },
      {
        onSuccess: () => {
          toast.success("Đã xoá việc");
          setDeleting(null);
        },
        onError: (err) => {
          const message = handleWriteError(err);
          if (message) setDeleteError(message);
          else setDeleting(null);
        },
      },
    );
  };

  const setFilters = (next: BoardFilters) => pushUrl(boardHref(next, taskId));

  const toolbar = (
    <BoardToolbar
      filters={filters}
      venues={venues}
      assignees={assignees.data ?? []}
      refreshing={isFetching && !isPending}
      openTotal={board?.openTotal ?? null}
      onRefresh={() => void refetch()}
      onAdd={() => setCreating(true)}
      onFiltersChange={setFilters}
      onFilterSheetChange={setFilterSheetOpen}
    />
  );

  let body;
  if (isPending || authRedirect || forbidden) {
    body = <BoardSkeleton />;
  } else if (!board) {
    body = (
      <SectionError
        title={BOARD_LOAD_ERROR_TITLE}
        message={BOARD_LOAD_ERROR_HINT}
        onRetry={() => void refetch()}
      />
    );
  } else {
    const doneHasMore = board.counts.DONE > board.columns.DONE.length && doneLimit < DONE_LIMIT_MAX;
    body = (
      <div aria-busy={isPlaceholderData || undefined}>
        <BoardColumns
          columns={board.columns}
          counts={board.counts}
          now={serverNow}
          filtered={filtered}
          pendingIds={pendingIds}
          doneHasMore={doneHasMore}
          loadingMore={isPlaceholderData}
          onShowMore={() =>
            setMore({
              key: filterKey,
              limit: Math.min(DONE_LIMIT_MAX, doneLimit + DONE_LIMIT_STEP),
            })
          }
          onOpen={openTask}
          onMenu={onMenu}
          onAdd={() => setCreating(true)}
          onClearFilters={() => setFilters({})}
          onDraggingChange={(value) => {
            setDragging(value);
            if (value) void queryClient.cancelQueries({ queryKey: ADMIN_TASKS_KEY });
          }}
          onDrop={requestMove}
        />
      </div>
    );
  }

  const sheetTask =
    taskId !== null && board ? (findTask(board.columns, taskId) ?? undefined) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-[1280px] min-w-0 flex-1 flex-col gap-4 px-4 py-6 lg:px-8 lg:py-6">
      {toolbar}
      {body}

      <TaskSheet
        state={sheet}
        boardTask={sheetTask}
        now={serverNow}
        venues={venues}
        onClose={closeSheet}
      />
      <PickAssigneeDialog
        request={pick}
        onCancel={() => setPick(null)}
        onConfirm={(request, assignee: Ref) => {
          setPick(null);
          sendMove({ ...request, assignee });
        }}
      />
      <ConfirmDialog
        open={confirmNew !== null}
        onOpenChange={(open) => !open && setConfirmNew(null)}
        title="Chuyển về Mới?"
        description="Chuyển về Mới sẽ bỏ người làm. Tiếp tục?"
        confirmLabel="Chuyển về Mới"
        onConfirm={() => {
          if (confirmNew)
            sendMove({ task: confirmNew.task, status: "NEW", afterId: confirmNew.afterId });
          setConfirmNew(null);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xoá công việc này?"
        description="Không khôi phục được."
        confirmLabel="Xoá việc"
        destructive
        pending={remove.isPending}
        onConfirm={confirmDelete}
        onCloseAutoFocus={(event) => {
          const id = deleteFocusRef.current;
          const trigger = id ? document.getElementById(menuTriggerId(id)) : null;
          if (trigger) {
            event.preventDefault();
            trigger.focus();
          }
        }}
      >
        {deleteError && <FormAlert message={deleteError} />}
      </ConfirmDialog>
    </div>
  );
}

"use client";

import { PAGE_SPACING } from "@/components/layout/page-header";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { SectionError } from "@/components/feedback/section-error";
import { useAuthRedirect } from "@/features/my-bookings/use-auth-redirect";
import { useServerNow } from "@/features/my-bookings/use-server-now";
import { useVenueList } from "@/features/venues/api";
import { pushUrl, replaceUrl } from "@/lib/url-history";
import { DONE_LIMIT_DEFAULT, DONE_LIMIT_MAX, DONE_LIMIT_STEP } from "@/lib/validation/tasks";
import { ADMIN_TASKS_KEY, boardKey, useAssignees, useBoard, useBoardMutating } from "../api";
import { findTask, moveDownAfterId, moveUpAfterId } from "../board-order";
import { BOARD_LOAD_ERROR_HINT, BOARD_LOAD_ERROR_TITLE, isForbidden } from "../errors";
import {
  boardHref,
  hasFilters,
  parseBoardFilters,
  readTaskId,
  type BoardFilters,
} from "../search-params";
import type { BoardTaskView } from "../types";
import { BoardColumns } from "./board-columns";
import { BoardSkeleton } from "./board-skeleton";
import { BoardToolbar } from "./board-toolbar";
import { DeleteTaskDialog } from "./delete-task-dialog";
import { PickAssigneeDialog } from "./pick-assignee-dialog";
import type { TaskMenuAction } from "./task-actions-menu";
import { TaskSheet, type SheetState } from "./task-sheet";
import { useBoardMoves } from "./use-board-moves";
import { useDeleteFromMenu } from "./use-delete-from-menu";

// /admin/tasks phía trình duyệt (design 4.1, 4.2, US-01..US-04). URL là nguồn của bộ lọc và sheet
// (`?taskId=`); "Xem thêm" (doneLimit) giữ trong state. Polling 60 giây tạm dừng khi đang kéo, khi
// sheet / hộp thoại mở và khi còn thao tác ghi (BR-13). Kéo thả / menu "⋯" → `useBoardMoves`; xoá từ
// menu → `useDeleteFromMenu`. Quyền thật kiểm ở API: 401 → /login?next=<URL hiện tại>, 403 → refresh
// để AreaGate hiện "Không có quyền".

export function TasksBoardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseBoardFilters(searchParams), [searchParams]);
  const taskId = readTaskId(searchParams);
  const filtered = hasFilters(filters);
  const filterKey = boardHref(filters);

  // "Xem thêm" theo từng bộ lọc: đổi lọc → về 20
  const [more, setMore] = useState<{ key: string; limit: number }>({
    key: filterKey,
    limit: DONE_LIMIT_DEFAULT,
  });
  const doneLimit = more.key === filterKey ? more.limit : DONE_LIMIT_DEFAULT;

  // `?new=1` (lối tắt "Tạo việc" ở trang Tổng quan): mở sẵn hộp tạo việc rồi xoá tham số khỏi URL
  const [creating, setCreating] = useState(() => searchParams.getAll("new")[0] === "1");
  const hasNewParam = searchParams.has("new");
  useEffect(() => {
    if (hasNewParam) replaceUrl(boardHref(filters, taskId));
  }, [hasNewParam, filters, taskId]);
  const [dragging, setDragging] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const mutating = useBoardMutating();
  const key = boardKey(filters, doneLimit);
  const moves = useBoardMoves({ filtered, boardKey: key });
  const deletion = useDeleteFromMenu();

  const sheet: SheetState = creating
    ? { mode: "create" }
    : taskId !== null
      ? { mode: "edit", taskId }
      : null;
  const paused =
    dragging ||
    sheet !== null ||
    filterSheetOpen ||
    moves.dialogOpen ||
    deletion.isOpen ||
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

  const board = data?.data;

  const openTask = (task: BoardTaskView) => replaceUrl(boardHref(filters, task.id));
  const closeSheet = useCallback(() => {
    setCreating(false);
    if (taskId !== null) replaceUrl(boardHref(filters));
  }, [taskId, filters]);

  const onMenu = (task: BoardTaskView, action: TaskMenuAction) => {
    if (!board) return;
    switch (action.kind) {
      case "move":
        // "Chuyển sang…" → đầu cột đích (BR-06)
        moves.requestMove(task, action.status, null);
        return;
      case "up": {
        const afterId = moveUpAfterId(board.columns, task.id);
        if (afterId !== undefined) moves.requestMove(task, task.status, afterId);
        return;
      }
      case "down": {
        const afterId = moveDownAfterId(board.columns, task.id);
        if (afterId !== undefined) moves.requestMove(task, task.status, afterId);
        return;
      }
      case "edit":
        openTask(task);
        return;
      case "delete":
        deletion.open(task);
        return;
    }
  };

  const setFilters = (next: BoardFilters) => pushUrl(boardHref(next, taskId));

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
          pendingIds={moves.pendingIds}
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
          onDrop={moves.requestMove}
        />
      </div>
    );
  }

  const boardTitle = taskId !== null && board ? findTask(board.columns, taskId)?.title : undefined;

  return (
    <div className={`flex w-full min-w-0 flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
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
      {body}

      <TaskSheet
        state={sheet}
        boardTitle={boardTitle}
        now={serverNow}
        venues={venues}
        onClose={closeSheet}
      />
      <PickAssigneeDialog {...moves.pickDialog} />
      <ConfirmDialog
        {...moves.confirmNewDialog}
        title="Chuyển về Mới?"
        description="Chuyển về Mới sẽ bỏ người làm. Tiếp tục?"
        confirmLabel="Chuyển về Mới"
      />
      <DeleteTaskDialog {...deletion.dialog} />
    </div>
  );
}

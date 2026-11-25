"use client";

import {
  keepPreviousData,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { CreateTaskBody, UpdateTaskBody } from "@/lib/validation/tasks";
import { applyMove, currentAfterId, locate, replaceTask } from "./board-order";
import { boardApiQuery, type BoardFilters } from "./search-params";
import type {
  AssigneesResponse,
  BoardData,
  BoardTaskView,
  BoardResponse,
  MyTasksResponse,
  Ref,
  StaffTaskStatus,
  TaskResponse,
  TaskStatus,
  TaskView,
} from "./types";

// Dữ liệu của /admin/tasks và /staff/tasks (design 4.2, 4.3, 4.4). Key bắt đầu bằng "admin-tasks" /
// "staff-tasks" (startSession xoá mọi key trừ "me" khi đổi tài khoản). Polling 60 giây chỉ khi tab
// đang hiện; trang truyền `paused` = đang kéo ∨ sheet / hộp thoại mở ∨ còn mutation (BR-13).

export const ADMIN_TASKS_KEY = ["admin-tasks"] as const;
export const boardKey = (filters: BoardFilters, doneLimit: number) =>
  [...ADMIN_TASKS_KEY, "board", filters, doneLimit] as const;
export const taskKey = (id: number) => [...ADMIN_TASKS_KEY, "task", id] as const;
export const assigneesKey = (venueId: number | null) =>
  [...ADMIN_TASKS_KEY, "assignees", venueId] as const;
export const STAFF_TASKS_KEY = ["staff-tasks"] as const;

/** Mọi mutation ghi của bảng (để biết còn thao tác đang chờ → tạm dừng polling). */
export const TASK_MUTATION_KEY = [...ADMIN_TASKS_KEY, "write"] as const;
export const MOVE_MUTATION_KEY = [...TASK_MUTATION_KEY, "move"] as const;
export const STAFF_MUTATION_KEY = [...STAFF_TASKS_KEY, "transition"] as const;

export const REFETCH_MS = 60_000;

const polling = (paused: boolean) => ({
  refetchInterval: paused ? (false as const) : REFETCH_MS,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: !paused,
});

export function useBoard(filters: BoardFilters, doneLimit: number, paused: boolean) {
  return useQuery({
    queryKey: boardKey(filters, doneLimit),
    queryFn: ({ signal }) => {
      const query = boardApiQuery(filters, doneLimit);
      return apiFetch<BoardResponse>(query ? `/api/admin/tasks?${query}` : "/api/admin/tasks", {
        signal,
        cache: "no-store",
      });
    },
    staleTime: 0,
    // "Xem thêm" / đổi lọc: giữ bảng cũ tới khi có dữ liệu mới (không nháy skeleton)
    placeholderData: keepPreviousData,
    ...polling(paused),
  });
}

/**
 * Chi tiết một việc cho sheet sửa (có mô tả – thẻ bảng không có, L-5). Lỗi 4xx (404 việc đã xoá)
 * không thử lại (QueryProvider) và không bị `refreshTasks` gọi lại (BUG-01).
 */
export function useTask(id: number | null) {
  return useQuery({
    queryKey: taskKey(id ?? 0),
    queryFn: async ({ signal }) =>
      (await apiFetch<TaskResponse>(`/api/admin/tasks/${id}`, { signal, cache: "no-store" })).data,
    enabled: id !== null,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** Nhân viên đang hoạt động (theo cụm của sân / đơn đang chọn; null = mọi cụm). */
export function useAssignees(venueId: number | null, enabled = true) {
  return useQuery({
    queryKey: assigneesKey(venueId),
    queryFn: async ({ signal }) =>
      (
        await apiFetch<AssigneesResponse>(
          venueId === null
            ? "/api/admin/tasks/assignees"
            : `/api/admin/tasks/assignees?venueId=${venueId}`,
          { signal, cache: "no-store" },
        )
      ).data,
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

/** Còn thao tác ghi bảng đang chờ (tạm dừng polling, BR-13). */
export const useBoardMutating = (): boolean =>
  useIsMutating({ mutationKey: TASK_MUTATION_KEY }) > 0;

const TASK_DETAIL_KEY = [...ADMIN_TASKS_KEY, "task"] as const;

/**
 * Tải lại bảng (và danh sách người làm) sau một thao tác ghi / lỗi 404 · 409. KHÔNG gọi lại chi tiết
 * việc đang mở trong sheet (BUG-01: việc vừa bị xoá → 404 lặp, nhiều toast); chỉ đánh dấu cũ để lần mở
 * sau tải mới.
 */
export function refreshTasks(queryClient: QueryClient): Promise<void> {
  void queryClient.invalidateQueries({ queryKey: TASK_DETAIL_KEY, refetchType: "none" });
  return queryClient.invalidateQueries({
    queryKey: ADMIN_TASKS_KEY,
    predicate: (query) => query.queryKey[1] !== TASK_DETAIL_KEY[1],
  });
}

export const createTask = async (body: CreateTaskBody) =>
  (await apiFetch<TaskResponse>("/api/admin/tasks", { method: "POST", json: body })).data;

export const updateTask = async ({ id, body }: { id: number; body: UpdateTaskBody }) =>
  (await apiFetch<TaskResponse>(`/api/admin/tasks/${id}`, { method: "PATCH", json: body })).data;

export const deleteTask = ({ id, version }: { id: number; version: number }) =>
  apiFetch<undefined>(`/api/admin/tasks/${id}?version=${version}`, { method: "DELETE" });

function useBoardWrite<V, T>(mutationFn: (v: V) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_MUTATION_KEY,
    mutationFn,
    onSettled: () => refreshTasks(queryClient),
  });
}

export const useCreateTask = () => useBoardWrite(createTask);
export const useUpdateTask = () => useBoardWrite(updateTask);
export const useDeleteTask = () => useBoardWrite(deleteTask);

// ----- Kéo thả / menu "⋯" (lạc quan + hoàn tác) -----

export type MoveVariables = {
  task: BoardTaskView;
  status: TaskStatus;
  afterId: number | null;
  /** Người làm chọn trong hộp "Chọn người làm" (rời Mới khi chưa giao). */
  assignee?: Ref;
};

export const moveBody = ({ task, status, afterId, assignee }: MoveVariables) => {
  const body: { version: number; status: TaskStatus; afterId: number | null; assigneeId?: number } =
    { version: task.version, status, afterId };
  if (assignee) body.assigneeId = assignee.id;
  return body;
};

export const moveTask = async (variables: MoveVariables) =>
  (
    await apiFetch<TaskResponse>(`/api/admin/tasks/${variables.task.id}/move`, {
      method: "POST",
      json: moveBody(variables),
    })
  ).data;

type MoveContext = { from: TaskStatus; afterId: number | null; task: BoardTaskView } | null;

type BoardSnapshot = BoardResponse | undefined;

/**
 * @param key query key của bảng đang hiện (bộ lọc + doneLimit) – nơi cập nhật lạc quan.
 */
export function useMoveTask(key: readonly unknown[]) {
  const queryClient = useQueryClient();
  const update = (fn: (board: BoardData) => BoardData) =>
    queryClient.setQueryData<BoardResponse>(key, (old) =>
      old ? { ...old, data: fn(old.data) } : old,
    );
  return useMutation({
    mutationKey: MOVE_MUTATION_KEY,
    mutationFn: moveTask,
    onMutate: async (variables): Promise<MoveContext> => {
      await queryClient.cancelQueries({ queryKey: ADMIN_TASKS_KEY });
      const snapshot = queryClient.getQueryData<BoardSnapshot>(key);
      const columns = snapshot?.data.columns;
      const at = columns ? locate(columns, variables.task.id) : null;
      if (!columns || !at) return null;
      const context: MoveContext = {
        from: at.status,
        afterId: currentAfterId(columns, variables.task.id),
        task: columns[at.status][at.index],
      };
      update((board) =>
        applyMove(board, variables.task.id, {
          status: variables.status,
          afterId: variables.afterId,
          assignee: variables.assignee ?? undefined,
        }),
      );
      return context;
    },
    onSuccess: (task) => update((board) => replaceTask(board, task)),
    onError: (_error, variables, context) => {
      if (!context) return;
      // Đưa đúng thẻ này về chỗ cũ (không ghi đè thao tác khác đang chờ)
      update((board) =>
        replaceTask(
          applyMove(board, variables.task.id, {
            status: context.from,
            afterId: context.afterId,
            assignee: context.task.assignee,
          }),
          context.task,
        ),
      );
    },
    onSettled: () => refreshTasks(queryClient),
  });
}

/** id các thẻ đang chờ lưu move: khoá thẻ, không gửi move thứ hai cho cùng thẻ (TC-152 i). */
export function usePendingMoveIds(): ReadonlySet<number> {
  const ids = useMutationState({
    filters: { mutationKey: MOVE_MUTATION_KEY, status: "pending" },
    select: (mutation) => (mutation.state.variables as MoveVariables | undefined)?.task.id,
  });
  return new Set(ids.filter((id): id is number => typeof id === "number"));
}

// ----- Nhân viên -----

export function useMyTasks(paused: boolean) {
  return useQuery({
    queryKey: STAFF_TASKS_KEY,
    queryFn: ({ signal }) =>
      apiFetch<MyTasksResponse>("/api/staff/tasks", { signal, cache: "no-store" }),
    staleTime: 0,
    ...polling(paused),
  });
}

export type TransitionVariables = { task: TaskView; status: StaffTaskStatus };

export const transitionTask = async ({ task, status }: TransitionVariables) =>
  (
    await apiFetch<TaskResponse>(`/api/staff/tasks/${task.id}/transition`, {
      method: "POST",
      json: { version: task.version, status },
    })
  ).data;

export function useTransitionTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: STAFF_MUTATION_KEY,
    mutationFn: transitionTask,
    onSettled: () => queryClient.invalidateQueries({ queryKey: STAFF_TASKS_KEY }),
  });
}

export const useStaffMutating = (): boolean =>
  useIsMutating({ mutationKey: STAFF_MUTATION_KEY }) > 0;

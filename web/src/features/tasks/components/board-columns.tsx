"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Inbox, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOUCH_TARGET } from "@/lib/touch";
import { SCREEN_READER_INSTRUCTIONS, makeAnnouncements } from "../announcements";
import {
  columnDragId,
  computeDrop,
  findTask,
  locate,
  moveTaskLocal,
  statusOfColumnId,
} from "../board-order";
import {
  COLUMN_LABELS,
  TASK_STATUSES,
  isTaskStatus,
  type TaskColumns,
  type TaskStatus,
  type BoardTaskView,
} from "../types";
import { countOverdue } from "../due";
import { DragTracker, type DragState } from "../drag-tracker";
import { TaskActionsMenu, type TaskMenuAction } from "./task-actions-menu";
import { SortableTaskCard, TaskCardOverlay, taskCardId } from "./task-card";
import { tourAttr } from "@/features/guided-tours/tour-attr";
import type { TourTarget } from "@/features/guided-tours/targets";

// 4 cột + kéo thả (design 4.1, 4.2, BR-14, TC-151, TC-162). Một DndContext → 4 SortableContext (mỗi
// cột cũng là droppable để thả vào cột rỗng) → useSortable mỗi thẻ; DragOverlay vẽ thẻ đang kéo.
// Khi kéo, thứ tự đổi trong state CỤC BỘ (onDragOver); thả → computeDrop → `onDrop` (trang quyết định
// gửi / hỏi người làm / hỏi về Mới / bỏ qua). Esc / huỷ → bỏ state cục bộ, thẻ về chỗ cũ.
// Thả ra ngoài mọi vùng (over = null) = huỷ: thẻ về chỗ cũ, không gửi (gợi ý 1 review).
// Điện thoại (< 1024px): thanh nút chuyển cột (`nav`) + 4 cột cuộn ngang snap, mỗi cột 85vw; máy
// tính: lưới 4 cột.

/** Cấu hình cảm biến (TC-151): chuột không trễ, chạm nhấn giữ 0,25 s, bàn phím theo thứ tự thẻ. */
export const MOUSE_ACTIVATION = { distance: 5 } as const;
export const TOUCH_ACTIVATION = { delay: 250, tolerance: 5 } as const;

/** Cột mà bài hướng dẫn chỉ vào (kéo thẻ từ Đã giao sang Đang làm). */
const COLUMN_TOUR: Partial<Record<TaskStatus, TourTarget>> = {
  ASSIGNED: "kanban-col-assigned",
  IN_PROGRESS: "kanban-col-in-progress",
};

export const columnSectionId = (status: TaskStatus) => `task-column-${status}`;
const columnHeadingId = (status: TaskStatus) => `task-column-title-${status}`;

type Props = {
  columns: TaskColumns;
  counts: Record<TaskStatus, number>;
  now: number | null;
  filtered: boolean;
  pendingIds: ReadonlySet<number>;
  doneHasMore: boolean;
  loadingMore: boolean;
  onShowMore: () => void;
  onOpen: (task: BoardTaskView) => void;
  onMenu: (task: BoardTaskView, action: TaskMenuAction) => void;
  onAdd: () => void;
  onDraggingChange: (dragging: boolean) => void;
  /** Thả xong ở chỗ khác chỗ cũ: cột đích + thẻ ngay trên (null = đầu cột). */
  onDrop: (task: BoardTaskView, status: TaskStatus, afterId: number | null) => void;
};

export function BoardColumns(props: Props) {
  const { columns, now, onDraggingChange, onDrop } = props;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: MOUSE_ACTIVATION }),
    useSensor(TouchSensor, { activationConstraint: TOUCH_ACTIVATION }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const [drag, setDrag] = useState<DragState | null>(null);
  // Bản ghi mới nhất cho câu đọc màn hình và onDragEnd (chạy cùng lượt với onDragOver, trước render)
  const [{ tracker, announcements }] = useState(() => {
    const t = new DragTracker();
    return { tracker: t, announcements: makeAnnouncements(t.place) };
  });
  useEffect(() => {
    tracker.setColumns(columns);
  }, [tracker, columns]);

  // Thả xong (đặc biệt bằng bàn phím): thẻ có thể đã sang cột khác (dựng lại) → trả focus về thẻ
  const [refocusId, setRefocusId] = useState<number | null>(null);
  useEffect(() => {
    if (refocusId === null) return;
    const el = document.getElementById(taskCardId(refocusId));
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (el && lost) el.focus({ preventScroll: true });
  }, [refocusId, columns, drag]);

  const shown = drag?.columns ?? columns;
  const activeTask = drag ? findTask(drag.columns, drag.id) : null;
  const activeStatus = drag ? (locate(drag.columns, drag.id)?.status ?? null) : null;

  const track = (next: DragState | null) => {
    tracker.setDrag(next);
    setDrag(next);
  };

  // Nút nổi Rái Cá mờ đi khi đang kéo thẻ (không che cột sát góc dưới phải): cờ trên <html>
  const setDraggingFlag = (dragging: boolean) => {
    if (dragging) document.documentElement.dataset.dragging = "true";
    else delete document.documentElement.dataset.dragging;
  };
  useEffect(() => () => setDraggingFlag(false), []);

  const end = () => {
    track(null);
    setDraggingFlag(false);
    onDraggingChange(false);
  };

  const handleStart = ({ active }: DragStartEvent) => {
    if (typeof active.id !== "number") return;
    tracker.setDropped(null);
    tracker.setOverView(null);
    track({ id: active.id, columns });
    setDraggingFlag(true);
    onDraggingChange(true);
  };

  const handleOver = ({ active, over }: DragOverEvent) => {
    const current = tracker.drag;
    if (!current || !over || typeof active.id !== "number") return;
    const from = locate(current.columns, active.id);
    const overStatus =
      statusOfColumnId(over.id) ??
      (typeof over.id === "number" ? (locate(current.columns, over.id)?.status ?? null) : null);
    if (!from || overStatus === null) return;
    if (overStatus === from.status) {
      // Cùng cột: SortableContext tự vẽ chỗ mới, chốt ở onDragEnd; chỉ ghi dự kiến cho câu đọc
      tracker.setOverView({
        overId: over.id,
        columns: moveTaskLocal(current.columns, active.id, over.id),
      });
      return;
    }
    // Sang cột khác: chèn trước / sau thẻ dưới con trỏ tuỳ thẻ đang kéo ở nửa trên hay nửa dưới
    const translated = active.rect.current.translated;
    const below = translated !== null && translated.top > over.rect.top + over.rect.height / 2;
    const moved = moveTaskLocal(current.columns, active.id, over.id, below);
    tracker.setOverView({ overId: over.id, columns: moved });
    if (moved !== current.columns) track({ ...current, columns: moved });
  };

  const handleEnd = ({ active, over }: DragEndEvent) => {
    const current = tracker.drag;
    if (!current || typeof active.id !== "number" || over === null) {
      // Thả ra ngoài (kể cả sau khi đã rê qua cột khác) = huỷ: bỏ thứ tự cục bộ
      tracker.setDropped(null);
      if (typeof active.id === "number") setRefocusId(active.id);
      end();
      return;
    }
    const finalColumns = moveTaskLocal(current.columns, active.id, over.id);
    tracker.setDropped(finalColumns);
    setRefocusId(active.id);
    end();
    const drop = computeDrop(finalColumns, active.id);
    const task = findTask(columns, active.id);
    if (drop && task) onDrop(task, drop.status, drop.afterId);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      accessibility={{ announcements, screenReaderInstructions: SCREEN_READER_INSTRUCTIONS }}
      onDragStart={handleStart}
      onDragOver={handleOver}
      onDragEnd={handleEnd}
      onDragCancel={() => {
        tracker.setDropped(null);
        end();
      }}
    >
      <ColumnsLayout {...props} shown={shown} highlight={activeStatus} />
      <DragOverlay>
        {activeTask ? <TaskCardOverlay task={activeTask} now={now} /> : null}
      </DragOverlay>
    </DndContext>
  );
}

function ColumnsLayout({
  shown,
  highlight,
  counts,
  ...rest
}: Props & { shown: TaskColumns; highlight: TaskStatus | null }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<TaskStatus>("NEW");

  // Tab đang chọn theo cột đang thấy (điện thoại)
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        const status = visible?.target.getAttribute("data-status");
        if (status && isTaskStatus(status)) setActiveTab(status);
      },
      { root, threshold: 0.6 },
    );
    for (const status of TASK_STATUSES) {
      const el = document.getElementById(columnSectionId(status));
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const goTo = (status: TaskStatus) => {
    setActiveTab(status);
    document
      .getElementById(columnSectionId(status))
      ?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Nút chuyển tới cột (điện thoại): không phải tab – mọi cột luôn có trong trang (review) */}
      <nav
        aria-label="Cột công việc"
        className="sticky top-0 z-10 -mx-4 flex overflow-x-auto border-b bg-background px-2 lg:hidden"
      >
        {TASK_STATUSES.map((status) => {
          const selected = activeTab === status;
          return (
            <button
              key={status}
              type="button"
              aria-current={selected ? "true" : undefined}
              aria-controls={columnSectionId(status)}
              onClick={() => goTo(status)}
              className={cn(
                "flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-2 text-sm font-medium whitespace-nowrap",
                selected
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground",
              )}
            >
              {COLUMN_LABELS[status]}
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs leading-4",
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {counts[status]}
              </span>
            </button>
          );
        })}
      </nav>
      <div
        ref={scrollRef}
        {...tourAttr("kanban-columns")}
        className="relative -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:snap-none lg:grid-cols-4 lg:gap-4 lg:overflow-visible lg:px-0"
      >
        {TASK_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            {...rest}
            status={status}
            tasks={shown[status]}
            count={counts[status]}
            highlight={highlight === status}
          />
        ))}
      </div>
    </div>
  );
}

type ColumnProps = Omit<Props, "columns" | "counts" | "onDraggingChange" | "onDrop"> & {
  status: TaskStatus;
  tasks: BoardTaskView[];
  count: number;
  highlight: boolean;
};

function BoardColumn({
  status,
  tasks,
  count,
  highlight,
  now,
  filtered,
  pendingIds,
  doneHasMore,
  loadingMore,
  onShowMore,
  onOpen,
  onMenu,
  onAdd,
}: ColumnProps) {
  const { setNodeRef } = useDroppable({ id: columnDragId(status), data: { type: "column" } });
  const reorderable = !filtered && status !== "DONE";
  const label = COLUMN_LABELS[status];
  // Các cột chưa Xong luôn tải đủ (chỉ cột Xong bị giới hạn), nên đếm trên danh sách đang hiện là đúng
  const overdue = status === "DONE" || now === null ? 0 : countOverdue(tasks, now);

  let empty: ReactNode = null;
  if (tasks.length === 0) {
    // Đang lọc: một dòng mảnh, không nút (thanh chip phía trên đã có "Xoá tất cả bộ lọc")
    empty = filtered ? (
      <p className="px-2 py-3 text-sm text-muted-foreground">Không có việc khớp bộ lọc</p>
    ) : (
      <EmptyColumn icon={<Inbox aria-hidden="true" />} text="Chưa có việc">
        {status === "NEW" && (
          <Button type="button" variant="outline" className={TOUCH_TARGET} onClick={onAdd}>
            <Plus aria-hidden="true" />
            Thêm việc
          </Button>
        )}
      </EmptyColumn>
    );
  }

  return (
    <section
      id={columnSectionId(status)}
      {...(COLUMN_TOUR[status] ? tourAttr(COLUMN_TOUR[status]) : {})}
      data-status={status}
      aria-labelledby={columnHeadingId(status)}
      className={cn(
        // relative: chữ sr-only (absolute) nằm trong cột, không kéo rộng trang trên điện thoại
        "relative flex w-[85vw] max-w-sm shrink-0 snap-start flex-col gap-2 rounded-xl bg-muted px-2 pt-1 pb-2 lg:w-auto lg:max-w-none",
        highlight && "bg-drop-target ring-2 ring-foreground",
      )}
    >
      <div className="flex h-11 items-center gap-2 pl-2">
        <h2 id={columnHeadingId(status)} className="text-base font-semibold">
          {label}
        </h2>
        <span className="rounded-full border bg-background px-2 text-xs leading-4 font-medium text-muted-foreground">
          <span className="sr-only">Số việc: </span>
          {count}
        </span>
        {overdue > 0 && (
          // Chữ, không chỉ màu (wave5 3.1); red-800 đạt AA trên nền cột
          <span className="text-xs font-medium text-red-800 dark:text-red-300">
            · {overdue} quá hạn
          </span>
        )}
        <span className="flex-1" />
        {status === "NEW" && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Thêm việc vào cột Mới"
            onClick={onAdd}
          >
            <Plus aria-hidden="true" />
          </Button>
        )}
      </div>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div
          ref={setNodeRef}
          className="flex min-h-24 flex-col gap-2 lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto"
        >
          {tasks.map((task, index) => (
            <SortableTaskCard
              key={task.id}
              task={task}
              now={now}
              locked={pendingIds.has(task.id)}
              onOpen={() => onOpen(task)}
              menu={
                <TaskActionsMenu
                  task={task}
                  canMoveUp={reorderable && index > 0}
                  canMoveDown={reorderable && index < tasks.length - 1}
                  locked={pendingIds.has(task.id)}
                  onAction={(action) => onMenu(task, action)}
                />
              }
            />
          ))}
          {empty}
        </div>
      </SortableContext>
      {status === "DONE" && doneHasMore && (
        <Button
          type="button"
          variant="outline"
          className={cn(TOUCH_TARGET, "w-full bg-background")}
          disabled={loadingMore}
          aria-busy={loadingMore}
          onClick={onShowMore}
        >
          Xem thêm
        </Button>
      )}
    </section>
  );
}

function EmptyColumn({
  icon,
  text,
  children,
}: {
  icon: ReactNode;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl bg-background/60 px-3 py-6 text-center">
      <span className="text-muted-foreground [&_svg]:size-6">{icon}</span>
      <p className="text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

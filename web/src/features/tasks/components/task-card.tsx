"use client";

import type { CSSProperties, ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { dueBorderClass, dueFlag, dueState } from "../due";
import type { BoardTaskView } from "../types";
import { AssigneeLine, AttachmentLine, DUE_LABEL, TaskLabel } from "./task-bits";

// Thẻ công việc (ui-design TaskCard, design 4.1, TC-158): `article`, tiêu đề tối đa 2 dòng, người làm,
// gắn kèm, hạn + nhãn (Xong không nhãn hạn – Q-QA-08), nút "⋯" (truyền qua `menu`).
// Kéo thả: cả thẻ nhận chuột / nhấn giữ; bàn phím: thẻ (article, tabIndex 0) là điểm kích hoạt –
// Space / Enter nhấc. Tiêu đề là nút riêng để mở chi tiết (Enter trên tiêu đề không nhấc thẻ).

export const taskCardId = (taskId: number) => `task-card-${taskId}`;
const titleId = (taskId: number) => `task-title-${taskId}`;

type ViewProps = {
  task: BoardTaskView;
  now: number | null;
  menu?: ReactNode;
  onOpen?: () => void;
  className?: string;
};

export function DueLine({ task, now }: { task: BoardTaskView; now: number | null }) {
  if (task.dueAt === null) return null;
  const state = now === null ? null : dueState(task.dueAt, task.status, now);
  const flag = now === null ? null : dueFlag(task.dueAt, task.status, now);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
      <span className="text-sm text-muted-foreground">
        <span className="sr-only">Hạn </span>
        {formatDateTime(task.dueAt)}
      </span>
      {state && <TaskLabel tone={state}>{DUE_LABEL[state]}</TaskLabel>}
      {flag === "today" && <TaskLabel tone="due-soon">Hôm nay</TaskLabel>}
    </div>
  );
}

/** Nội dung thẻ (không kéo thả) – dùng cho DragOverlay và thẻ trong cột. */
export function TaskCardBody({ task, now, menu, onOpen }: Omit<ViewProps, "className">) {
  return (
    <>
      <div className="flex items-start gap-1">
        <h3 id={titleId(task.id)} className="min-w-0 flex-1 pt-2 text-sm font-medium">
          {onOpen ? (
            <button
              type="button"
              className="line-clamp-2 w-full cursor-pointer rounded-sm text-left break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={(event) => {
                event.stopPropagation();
                onOpen();
              }}
            >
              {task.title}
            </button>
          ) : (
            <span className="line-clamp-2 break-words">{task.title}</span>
          )}
        </h3>
        {menu}
      </div>
      <div className="flex flex-col gap-2 pr-2">
        <AssigneeLine assignee={task.assignee} />
        <AttachmentLine attachment={task.attachment} />
        <DueLine task={task} now={now} />
      </div>
    </>
  );
}

const CARD =
  "flex flex-col gap-2 rounded-xl border bg-background pt-1 pr-1 pb-3 pl-3 text-foreground shadow-xs";

/** Viền trái theo hạn (wave5 3.3): quá hạn đỏ, hạn hôm nay màu cờ; việc Xong không tô. */
const dueBorder = (task: BoardTaskView, now: number | null): string =>
  now === null ? "" : dueBorderClass(dueFlag(task.dueAt, task.status, now));

/** Thẻ đang được kéo (DragOverlay): bóng, nghiêng nhẹ. */
export function TaskCardOverlay({ task, now }: { task: BoardTaskView; now: number | null }) {
  // dnd-kit đo phần tử con đầu tiên của DragOverlay làm khung va chạm: khung ngoài KHÔNG xoay (xoay
  // làm khung lệch trái 2px → phím mũi tên phải nhận nhầm chính cột hiện tại là "bên phải")
  return (
    <div aria-hidden="true">
      <article
        className={cn(
          CARD,
          dueBorder(task, now),
          "-rotate-2 cursor-grabbing shadow-lg ring-2 ring-foreground/10",
        )}
      >
        <TaskCardBody task={task} now={now} />
      </article>
    </div>
  );
}

type SortableProps = ViewProps & {
  /** Thẻ đang chờ lưu move: không kéo được (TC-152 i). */
  locked: boolean;
};

export function SortableTaskCard({ task, now, menu, onOpen, locked }: SortableProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: locked, data: { type: "task", status: task.status } });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };
  return (
    <article
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      id={taskCardId(task.id)}
      style={style}
      // Không lấy role="button" / aria-pressed của dnd-kit: thẻ là article chứa nút bên trong
      tabIndex={attributes.tabIndex}
      aria-roledescription="thẻ công việc kéo được"
      aria-describedby={attributes["aria-describedby"]}
      aria-labelledby={titleId(task.id)}
      aria-busy={locked || undefined}
      data-task-id={task.id}
      className={cn(
        CARD,
        dueBorder(task, now),
        "cursor-grab touch-manipulation outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-3 focus-visible:ring-ring/60",
        isDragging && "opacity-40",
        locked && "cursor-progress opacity-70",
      )}
      onClick={(event) => {
        // Bỏ qua bấm trong nút (⋯, tiêu đề) và trong menu (portal vẫn nổi bọt theo cây React)
        const target = event.target as Element;
        if (!event.currentTarget.contains(target) || target.closest("button")) return;
        onOpen?.();
      }}
      {...listeners}
    >
      <TaskCardBody task={task} now={now} menu={menu} onOpen={onOpen} />
    </article>
  );
}

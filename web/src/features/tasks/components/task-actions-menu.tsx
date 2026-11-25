"use client";

import { ArrowDown, ArrowRight, ArrowUp, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { COLUMN_LABELS, TASK_STATUSES, type TaskStatus, type BoardTaskView } from "../types";

// Menu "⋯" của thẻ (design 4.1, AC-04.6, Q7): phương án thay thế kéo thả, dùng được bằng bàn phím.
// "Chuyển sang…" = 3 cột còn lại (vào đầu cột đích); "Lên trên" / "Xuống dưới" chỉ hiện khi nơi gọi
// cho phép (không ở đầu / cuối cột, không ở cột Xong, không đang lọc).

export type TaskMenuAction =
  | { kind: "move"; status: TaskStatus }
  | { kind: "up" }
  | { kind: "down" }
  | { kind: "edit" }
  | { kind: "delete" };

type Props = {
  task: BoardTaskView;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Thẻ đang chờ lưu: khoá các mục chuyển. */
  locked?: boolean;
  onAction: (action: TaskMenuAction) => void;
};

const ITEM = "min-h-11 gap-2 lg:min-h-9";

export const menuTriggerId = (taskId: number) => `task-menu-${taskId}`;

export function TaskActionsMenu({ task, canMoveUp, canMoveDown, locked = false, onAction }: Props) {
  const targets = TASK_STATUSES.filter((s) => s !== task.status);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          id={menuTriggerId(task.id)}
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0"
          aria-label={`Tác vụ cho việc ${task.title}`}
          // Không để thao tác trên nút kích hoạt kéo thẻ
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onTouchStart={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-60"
        onCloseAutoFocus={(event) => {
          // Thẻ có thể vừa sang cột khác (nút "⋯" cũ đã bị gỡ): tìm lại nút theo id sau khi bảng vẽ lại
          event.preventDefault();
          const refocus = () => {
            const lost =
              document.activeElement === null || document.activeElement === document.body;
            if (lost)
              document.getElementById(menuTriggerId(task.id))?.focus({ preventScroll: true });
          };
          refocus();
          window.setTimeout(refocus, 300);
        }}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            Chuyển sang…
          </DropdownMenuLabel>
          {targets.map((status) => (
            <DropdownMenuItem
              key={status}
              className={ITEM}
              disabled={locked}
              onSelect={() => onAction({ kind: "move", status })}
            >
              <ArrowRight aria-hidden="true" />
              {COLUMN_LABELS[status]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        {(canMoveUp || canMoveDown) && (
          <>
            <DropdownMenuSeparator />
            {canMoveUp && (
              <DropdownMenuItem
                className={ITEM}
                disabled={locked}
                onSelect={() => onAction({ kind: "up" })}
              >
                <ArrowUp aria-hidden="true" />
                Lên trên
              </DropdownMenuItem>
            )}
            {canMoveDown && (
              <DropdownMenuItem
                className={ITEM}
                disabled={locked}
                onSelect={() => onAction({ kind: "down" })}
              >
                <ArrowDown aria-hidden="true" />
                Xuống dưới
              </DropdownMenuItem>
            )}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ITEM} onSelect={() => onAction({ kind: "edit" })}>
          <Pencil aria-hidden="true" />
          Sửa
        </DropdownMenuItem>
        <DropdownMenuItem
          className={ITEM}
          variant="destructive"
          onSelect={() => onAction({ kind: "delete" })}
        >
          <Trash2 aria-hidden="true" />
          Xoá
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

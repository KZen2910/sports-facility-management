"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAssignees } from "../api";
import { readErrorMessage } from "../errors";
import { COLUMN_LABELS, type Ref, type TaskStatus, type BoardTaskView } from "../types";
import { initials } from "./task-bits";

// Hộp chọn người làm khi kéo / "Chuyển sang…" một việc CHƯA GIAO ra khỏi cột Mới (AC-04.2).
// Danh sách = nhân viên đang hoạt động của cụm sân gắn với việc (không gắn → mọi nhân viên).
// Huỷ → thẻ về chỗ cũ; "Giao và chuyển" → move kèm assigneeId.

export type PickRequest = { task: BoardTaskView; status: TaskStatus; afterId: number | null };

type Props = {
  request: PickRequest | null;
  onCancel: () => void;
  onConfirm: (request: PickRequest, assignee: Ref) => void;
};

export function PickAssigneeDialog({ request, onCancel, onConfirm }: Props) {
  // Mỗi lần mở là một lựa chọn mới
  return (
    <PickAssigneeBody
      key={request ? `${request.task.id}-${request.status}` : "closed"}
      request={request}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

function PickAssigneeBody({ request, onCancel, onConfirm }: Props) {
  const venueId = request?.task.attachment?.venue.id ?? null;
  const query = useAssignees(venueId, request !== null);
  const [selected, setSelected] = useState<number | null>(null);
  const list = query.data ?? [];
  const chosen = list.find((a) => a.id === selected) ?? null;

  let body;
  if (query.isPending) {
    body = (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  } else if (query.isError) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2 text-sm">
        <p className="text-red-800 dark:text-red-300">{readErrorMessage(query.error)}</p>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => void query.refetch()}
        >
          Thử lại
        </Button>
      </div>
    );
  } else if (list.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        Không có nhân viên đang hoạt động ở cụm sân này.
      </p>
    );
  } else {
    body = (
      <fieldset className="flex max-h-72 flex-col overflow-y-auto rounded-lg border">
        <legend className="sr-only">Người làm</legend>
        {list.map((a) => (
          <label
            key={a.id}
            className="flex min-h-12 cursor-pointer items-center gap-3 border-b px-3 last:border-b-0 has-checked:bg-muted"
          >
            <input
              type="radio"
              name="pick-assignee"
              value={a.id}
              checked={selected === a.id}
              onChange={() => setSelected(a.id)}
              className="size-4 accent-foreground"
            />
            <span
              className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-medium"
              aria-hidden="true"
            >
              {initials(a.name)}
            </span>
            <span className="text-sm">{a.name}</span>
          </label>
        ))}
      </fieldset>
    );
  }

  return (
    <ConfirmDialog
      open={request !== null}
      onOpenChange={(open) => !open && onCancel()}
      title="Chọn người làm"
      description={
        request ? (
          <p>
            Việc “{request.task.title}” chưa có người làm. Chọn người làm để chuyển sang cột{" "}
            {COLUMN_LABELS[request.status]}.
          </p>
        ) : (
          ""
        )
      }
      confirmLabel="Giao và chuyển"
      loading={chosen === null}
      onConfirm={() => {
        if (request && chosen)
          onConfirm(request, { id: chosen.id, name: chosen.name, isActive: true });
      }}
    >
      {body}
    </ConfirmDialog>
  );
}

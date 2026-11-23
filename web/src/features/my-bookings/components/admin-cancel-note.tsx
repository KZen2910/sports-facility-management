"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";

// Ghi chú trên thẻ đơn bị sân huỷ hộ (admin-bookings 4.5, AC-03.6, Q4): "Sân đã huỷ đơn này: <lý do>"
// (không lý do → "Sân đã huỷ đơn này"). Lý do là văn bản thuần (React tự escape), cắt 2 dòng kèm nút
// "Xem thêm" khi dài.

/** Lý do dài hơn chừng này ký tự thì cắt 2 dòng (≈ 2 dòng ở 375px). */
export const NOTE_CLAMP_CHARS = 90;

export function AdminCancelNote({ reason }: { reason: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const long = reason !== null && reason.length > NOTE_CLAMP_CHARS;
  return (
    <div className="flex flex-col items-start gap-1 text-sm">
      <p id={id} className={cn("break-words text-foreground", long && !expanded && "line-clamp-2")}>
        <span className="font-medium">Sân đã huỷ đơn này</span>
        {reason ? `: ${reason}` : ""}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 lg:min-h-0"
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </div>
  );
}

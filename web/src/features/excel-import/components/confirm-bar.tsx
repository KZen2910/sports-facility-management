"use client";

import { useEffect, useId, useState } from "react";
import { Clock, Loader2, Lock, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EXPIRY_WARNING_MS } from "../constants";

// Thanh dưới (design 5.1, ui-design ConfirmBar): "Chọn file khác" + "Xác nhận nhập".
//   ready  – nút bật, chú thích "Bản xem trước hết hạn lúc HH:mm" (giờ VN; ≤ 5 phút → amber)
//   locked – nút `disabled` (lỗi dòng / không có thay đổi), chú thích nêu cách làm tiếp
//   demo   – nút aria-disabled (KHÔNG disabled, QA-9): bấm vẫn gửi, API trả 403 → toast
//   busy   – "Đang nhập…", 2 nút khoá, aria-busy
// 375px: cố định đáy màn hình chừa safe-area; từ 1024px: sticky cuối cột phải.

export type ConfirmBarMode = "ready" | "locked" | "demo" | "busy";

export const CONFIRM_LABEL = "Xác nhận nhập";
export const PICK_OTHER_LABEL = "Chọn file khác";
export const LOCKED_NOTE = "Sửa lỗi trong Excel rồi chọn file khác";
export const DEMO_NOTE = "Bản demo: chỉ xem trước";
export const BUSY_NOTE = "Đang nhập…";
export const expiryNote = (expiresAt: string): string =>
  `Bản xem trước hết hạn lúc ${formatTime(expiresAt)}`;

/** Còn ≤ 5 phút tới lúc hết hạn: một hẹn giờ duy nhất đúng mốc 5 phút (không đếm từng giây). */
export function useExpirySoon(expiresAt: string | null): boolean {
  const target = expiresAt === null ? null : new Date(expiresAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (target === null) return;
    const wait = target - EXPIRY_WARNING_MS - Date.now();
    if (wait <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [target]);
  return target !== null && target - now <= EXPIRY_WARNING_MS;
}

type Props = {
  mode: ConfirmBarMode;
  expiresAt?: string | null;
  /** Chú thích của mode locked (mặc định "Sửa lỗi trong Excel rồi chọn file khác"). */
  lockedNote?: string;
  onConfirm: () => void;
  onPickOther: () => void;
};

export function ConfirmBar({
  mode,
  expiresAt = null,
  lockedNote = LOCKED_NOTE,
  onConfirm,
  onPickOther,
}: Props) {
  const noteId = useId();
  const soon = useExpirySoon(mode === "ready" ? expiresAt : null);
  const busy = mode === "busy";

  const note =
    mode === "ready" && expiresAt
      ? { text: expiryNote(expiresAt), icon: Clock, tone: soon ? "amber" : "muted" }
      : mode === "locked"
        ? { text: lockedNote, icon: TriangleAlert, tone: "red" }
        : mode === "demo"
          ? { text: DEMO_NOTE, icon: Lock, tone: "muted" }
          : mode === "busy"
            ? { text: BUSY_NOTE, icon: Loader2, tone: "muted" }
            : null;
  const NoteIcon = note?.icon;

  return (
    <div
      aria-busy={busy}
      data-mode={mode}
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(0,0,0,0.08)] lg:sticky lg:inset-x-auto lg:bottom-4 lg:rounded-xl lg:border lg:pb-3 lg:shadow-md"
    >
      {note && NoteIcon && (
        <p
          id={noteId}
          className={cn(
            "flex items-center gap-1.5 text-xs",
            note.tone === "red" && "text-red-700 dark:text-red-300",
            note.tone === "amber" && "text-amber-800 dark:text-amber-200",
            note.tone === "muted" && "text-muted-foreground",
          )}
        >
          <NoteIcon className={cn("size-4 shrink-0", busy && "animate-spin")} aria-hidden="true" />
          {note.text}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 lg:ml-auto lg:flex">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={busy}
          onClick={onPickOther}
        >
          {PICK_OTHER_LABEL}
        </Button>
        <Button
          type="button"
          className={cn("h-11", mode === "demo" && "opacity-50")}
          disabled={busy || mode === "locked"}
          aria-disabled={mode === "demo" ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          onClick={onConfirm}
        >
          {mode === "demo" && <Lock aria-hidden="true" />}
          {CONFIRM_LABEL}
        </Button>
      </div>
    </div>
  );
}

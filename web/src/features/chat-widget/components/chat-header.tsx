"use client";

import type { ReactNode } from "react";
import { RotateCcw, X } from "lucide-react";
import { MASCOT_NAME } from "../config";
import { MascotStage } from "../mascot/mascot-stage";
import type { MascotLive, MascotState } from "../mascot/types";

type Props = {
  mascotState: MascotState;
  liveRef: { current: MascotLive };
  reducedMotion: boolean;
  theme: "light" | "dark";
  onReset: () => void;
  onClose: () => void;
  /** Chỗ cắm nút của bước 19 (hướng dẫn sử dụng); bước 15 không truyền gì. */
  actions?: ReactNode;
};

const ICON_BUTTON =
  "focus-ring inline-flex size-10 items-center justify-center rounded-full text-secondary-foreground hover:bg-background/60";

/** Đầu khung: linh vật 112px (điện thoại) / 96px (máy tính), tên, Bắt đầu lại, Đóng (thứ tự Tab: Bắt đầu lại rồi Đóng). */
export function ChatHeader({
  mascotState,
  liveRef,
  reducedMotion,
  theme,
  onReset,
  onClose,
  actions,
}: Props) {
  return (
    <div className="flex items-center gap-3 bg-secondary px-3 py-2">
      <MascotStage
        state={mascotState}
        liveRef={liveRef}
        reducedMotion={reducedMotion}
        theme={theme}
      />
      <p className="min-w-0 flex-1 truncate text-lg font-semibold text-secondary-foreground">
        {MASCOT_NAME}
      </p>
      <div className="flex shrink-0 items-center gap-1">
        {actions}
        <button type="button" aria-label="Bắt đầu lại" onClick={onReset} className={ICON_BUTTON}>
          <RotateCcw className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Đóng trò chuyện"
          onClick={onClose}
          className={ICON_BUTTON}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

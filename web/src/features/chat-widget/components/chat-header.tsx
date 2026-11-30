"use client";

import type { ReactNode } from "react";
import { RotateCcw, X } from "lucide-react";
import { MASCOT_NAME } from "../config";
import { MascotStage } from "../mascot/mascot-stage";
import type { MascotLive, MascotState } from "../mascot/types";
import { HEADER_CLASS, ICON_BUTTON_CLASS, NAME_CLASS } from "./panel-layout";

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
    <div className={HEADER_CLASS}>
      <MascotStage
        state={mascotState}
        liveRef={liveRef}
        reducedMotion={reducedMotion}
        theme={theme}
      />
      <p className={NAME_CLASS}>{MASCOT_NAME}</p>
      <div className="flex shrink-0 items-center gap-1">
        {actions}
        <button
          type="button"
          aria-label="Bắt đầu lại"
          onClick={onReset}
          className={ICON_BUTTON_CLASS}
        >
          <RotateCcw className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Đóng trò chuyện"
          onClick={onClose}
          className={ICON_BUTTON_CLASS}
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

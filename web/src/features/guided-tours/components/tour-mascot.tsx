"use client";

import { forwardRef, useRef } from "react";
import { ACTIVE_SKIN } from "@/features/chat-widget/mascot/active-skin";
import type { MascotLive, MascotState } from "@/features/chat-widget/mascot/types";

// Rái Cá trong bài hướng dẫn: luôn bản 2.5D (Q3, không bao giờ tải 3D), khung cố định 96px (≥ 640px) /
// 64px (< 640px). Vị trí do tour-layer đặt bằng style.transform (WAAPI bay theo đường cong); lật mặt
// bằng scaleX(-1) ở khung trong. Toàn bộ là trang trí (aria-hidden).

type Props = {
  state: MascotState;
  reducedMotion: boolean;
  theme: "light" | "dark";
  flip: boolean;
};

export const TourMascot = forwardRef<HTMLDivElement, Props>(function TourMascot(
  { state, reducedMotion, theme, flip },
  ref,
) {
  const liveRef = useRef<MascotLive>({ talk: 0, gaze: null });
  const Flat = ACTIVE_SKIN.Flat;
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-tour-mascot=""
      data-state={state}
      className="pointer-events-none fixed top-0 left-0 size-16 opacity-0 sm:size-24"
    >
      <div className="size-full" style={{ transform: flip ? "scaleX(-1)" : undefined }}>
        <Flat state={state} liveRef={liveRef} reducedMotion={reducedMotion} theme={theme} />
      </div>
    </div>
  );
});

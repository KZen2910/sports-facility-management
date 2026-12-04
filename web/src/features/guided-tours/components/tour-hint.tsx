"use client";

import { useEffect, useRef } from "react";
import { fabBottomOffset } from "@/features/chat-widget/visibility";
import { ACTIVE_SKIN } from "@/features/chat-widget/mascot/active-skin";
import type { MascotLive } from "@/features/chat-widget/mascot/types";
import { usePathname } from "next/navigation";
import { countHint, setNoHint } from "../hint-store";
import { PRIMARY_TOUR } from "../primary-tours";
import { startTour } from "../tour-store";
import type { HintProps } from "./tour-root";

// Bong bóng gợi ý lần đầu (US-02, design 4.8): cạnh nút nổi, Rái Cá vẫy tay. KHÔNG mở khung chat, KHÔNG
// lấy focus (người dùng đang làm việc khác); chỉ đọc một lần qua vùng aria-live của TourRoot. Chunk lười,
// chỉ nạp cho người đã đăng nhập đủ điều kiện (hint-policy.ts).

const HINT_ANNOUNCE = "Lần đầu dùng? Rái Cá chỉ bạn trong 1 phút nhé";
const BUTTON =
  "focus-ring inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm font-medium";

export default function TourHint({ owner, role, onClose, announce }: HintProps) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<MascotLive>({ talk: 0, gaze: null });
  const Flat = ACTIVE_SKIN.Flat;
  const navRem = fabBottomOffset(pathname, role);
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  // Đếm một lần gợi ý và báo cho trình đọc màn hình (một lần). Ref chặn đếm đôi khi StrictMode chạy
  // effect hai lần (dev).
  const counted = useRef(false);
  useEffect(() => {
    if (!counted.current) {
      counted.current = true;
      countHint(owner);
    }
    announce(HINT_ANNOUNCE);
    return () => announce("");
  }, [owner, announce]);

  // Esc (khi không có hộp thoại mở) và bấm ra ngoài = "Để sau"
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [onClose]);

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="Gợi ý hướng dẫn"
      data-tour-hint=""
      className={
        "fixed right-[calc(1rem+env(safe-area-inset-right))] z-40 flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-2 rounded-xl border bg-popover p-3 text-popover-foreground shadow-xl " +
        "[transform:translateY(calc(var(--sfc-bottom-bar,0px)*-1))] " +
        (navRem > 0
          ? "bottom-[calc(5rem+3.5rem+env(safe-area-inset-bottom))] md:bottom-[calc(5rem+env(safe-area-inset-bottom))]"
          : "bottom-[calc(5rem+env(safe-area-inset-bottom))]")
      }
    >
      <div className="flex items-center gap-2">
        <div aria-hidden="true" className="size-12 shrink-0">
          <Flat state="wave" liveRef={liveRef} reducedMotion={reducedMotion} theme="light" />
        </div>
        <p className="text-sm font-medium">Lần đầu dùng? Rái Cá chỉ bạn trong 1 phút nhé</p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        <button
          type="button"
          className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
          onClick={() => {
            onClose();
            startTour(PRIMARY_TOUR[role]);
          }}
        >
          Xem ngay
        </button>
        <button type="button" className={`${BUTTON} border`} onClick={onClose}>
          Để sau
        </button>
        <button
          type="button"
          className={`${BUTTON} text-muted-foreground`}
          onClick={() => {
            setNoHint(owner);
            onClose();
          }}
        >
          Không hiện lại
        </button>
      </div>
    </div>
  );
}

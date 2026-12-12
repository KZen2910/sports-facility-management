"use client";

import "./nav-progress.css";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SportBall } from "@/components/brand/sport-ball";
import { useBallSport } from "@/lib/ball-sport";
import { done, getState, subscribe, type NavPhase } from "@/lib/nav-progress";

const serverPhase = (): NavPhase => "idle";

/**
 * Thanh tải + bóng xoay khi chuyển trang chậm hơn 300ms. Bắt đầu từ `onRouterTransitionStart`
 * (instrumentation-client.ts), kết thúc khi đường dẫn hoặc query đổi. Thanh và bóng aria-hidden,
 * pointer-events: none, không lấy focus; một vùng role="status" ẩn đọc "Đang tải trang" đúng một lần
 * mỗi lượt. Bóng cùng môn với nút Sáng / Tối (lib/ball-sport).
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const phase = useSyncExternalStore(subscribe, () => getState().phase, serverPhase);
  const sport = useBallSport();

  // Trang mới đã vào (pathname / query đổi) → kết thúc thanh
  useEffect(() => {
    done();
  }, [pathname, search]);

  return (
    <>
      <div className="nav-progress-bar" data-phase={phase} aria-hidden="true" />
      <div className="nav-progress-ball" data-phase={phase} aria-hidden="true">
        <SportBall sport={sport} />
      </div>
      <div role="status" className="sr-only">
        {phase === "visible" ? "Đang tải trang" : ""}
      </div>
    </>
  );
}

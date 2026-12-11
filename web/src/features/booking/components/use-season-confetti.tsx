"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { shouldFireConfetti } from "@/lib/seasonal-theme";

/**
 * Nạp confetti Noel cho màn hình đặt sân thành công (design 4.6, BR-15). Thứ tự (Q19): kiểm MỌI điều
 * kiện trước (không `already`, mức SITE_FX trên <html>, không giảm chuyển động), chỉ khi đủ mới ghi khoá
 * sessionStorage rồi `import()`; ghi khoá trước import để StrictMode mount hai lần không bắn đôi. Không
 * ghi khoá khi không bắn (đang mức SITE, giảm chuyển động…). Storage bị chặn → không bắn.
 * `confettiStorageKey`: `sfc-confetti:booking:<id>` hoặc `sfc-confetti:series:<id>` (confettiKey).
 */
export function useSeasonConfetti(confettiStorageKey: string, already: boolean): ReactNode {
  const [Confetti, setConfetti] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (already) return;
    if (document.documentElement.getAttribute("data-season-scope") !== "site_fx") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let storage: Storage;
    try {
      storage = window.sessionStorage;
    } catch {
      return;
    }
    if (!shouldFireConfetti(storage, confettiStorageKey)) return;
    // Tải chunk lỗi (mạng): bỏ qua, confetti chỉ là trang trí; tránh unhandled rejection.
    void import("./season-confetti")
      .then((module) => setConfetti(() => module.default))
      .catch(() => {});
  }, [confettiStorageKey, already]);

  return Confetti ? <Confetti /> : null;
}

"use client";

import { useLayoutEffect, useState, type ComponentType, type ReactNode } from "react";
import { shouldFireConfetti } from "@/lib/seasonal-theme";

/**
 * Hoạt cảnh Noel cho màn hình đặt sân thành công (mở quà + pháo giấy, noel-nang-cao 4.9). Thứ tự (Q19):
 * kiểm MỌI điều kiện trước (không `already`, mức SITE_FX trên <html>, không giảm chuyển động), chỉ khi
 * đủ mới ghi khoá sessionStorage (một khoá cho cả hộp quà lẫn confetti) rồi `import()` confetti; ghi khoá
 * trước import để StrictMode mount hai lần không chạy đôi. Không ghi khoá khi không chạy. Storage bị
 * chặn → không chạy.
 *
 * Quyết định trong useLayoutEffect (trước lần vẽ đầu của trình duyệt) để khung hình đầu đã là trạng thái
 * bắt đầu của hoạt cảnh (`data-gift-play`). `play` nằm trong state: ở lần mount thứ hai của StrictMode
 * khoá đã ghi nên điều kiện sai, nhưng `play` vẫn giữ true.
 * `confettiStorageKey`: `sfc-confetti:booking:<id>` hoặc `sfc-confetti:series:<id>` (confettiKey).
 */
export function useSeasonCelebration(
  confettiStorageKey: string,
  already: boolean,
): { confetti: ReactNode; play: boolean } {
  const [Confetti, setConfetti] = useState<ComponentType | null>(null);
  const [play, setPlay] = useState(false);

  useLayoutEffect(() => {
    if (already) return;
    if (document.documentElement.getAttribute("data-season-scope") !== "site_fx") return;
    // TODO(PR2): "tet" gắn cứng; thay bằng bảng màu confetti theo danh mục khi làm confetti Tết.
    // Confetti hiện tại là của Noel; Tết có bảng màu riêng ở PR2 (design 4.2), chưa bắn gì ở PR1
    if (document.documentElement.getAttribute("data-season") === "tet") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let storage: Storage;
    try {
      storage = window.sessionStorage;
    } catch {
      return;
    }
    if (!shouldFireConfetti(storage, confettiStorageKey)) return;
    // Cố ý: quyết định phụ thuộc sessionStorage / <html>, chỉ có ở client, và phải xong trước lần vẽ đầu.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlay(true);
    // Tải chunk lỗi (mạng): bỏ qua, confetti chỉ là trang trí; tránh unhandled rejection.
    void import("./season-confetti")
      .then((module) => setConfetti(() => module.default))
      .catch(() => {});
  }, [confettiStorageKey, already]);

  return { confetti: Confetti ? <Confetti /> : null, play };
}

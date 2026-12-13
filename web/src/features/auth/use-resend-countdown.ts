"use client";

import { useCallback, useEffect, useState } from "react";

/** Chờ tối thiểu giữa hai lần gửi mã (BR-06). */
export const RESEND_SECONDS = 60;

/**
 * Đếm ngược "Gửi lại mã". Tính từ hạn chót theo `Date.now()` chứ không đếm số lần tick, nên tab bị
 * treo hay đồng hồ nhảy vẫn ra đúng số giây. Timer được dọn khi hết giờ hoặc unmount.
 * `startActive`: bắt đầu đếm ngay khi mount (vừa gửi mã ở bước 1).
 */
export function useResendCountdown(startActive: boolean, total = RESEND_SECONDS) {
  const [deadline, setDeadline] = useState<number | null>(() =>
    startActive ? Date.now() + total * 1000 : null,
  );
  const [now, setNow] = useState(() => Date.now());

  const running = deadline !== null && now < deadline;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const start = useCallback(() => {
    const current = Date.now();
    setNow(current);
    setDeadline(current + total * 1000);
  }, [total]);

  const remaining = deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
  return { remaining, active: remaining > 0, start };
}

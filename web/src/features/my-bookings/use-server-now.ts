"use client";

import { useEffect, useState } from "react";

// "Bây giờ" theo đồng hồ MÁY CHỦ (design my-account 4.1, AC-03.5): độ lệch = serverTime − lúc nhận
// dữ liệu (đồng hồ trình duyệt), cập nhật mỗi 30 giây để nút "Huỷ đơn" tự ẩn khi hết hạn. Trình duyệt
// chạy nhanh / chậm hơn máy chủ không làm nút ẩn sớm hay hiện lâu. Chỉ là gợi ý giao diện: máy chủ
// luôn kiểm lại khi huỷ (BR-06).

export const SERVER_NOW_TICK_MS = 30_000;

/**
 * @param serverTime `meta.serverTime` của lần tải gần nhất (ISO UTC); undefined khi chưa có dữ liệu
 * @param receivedAt lúc trình duyệt nhận dữ liệu đó (`dataUpdatedAt` của TanStack Query, ms)
 * @returns thời điểm hiện tại theo máy chủ (ms), hoặc null khi chưa có dữ liệu
 */
export function useServerNow(serverTime: string | undefined, receivedAt: number): number | null {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), SERVER_NOW_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  if (serverTime === undefined) return null;
  const server = Date.parse(serverTime);
  if (Number.isNaN(server) || receivedAt <= 0) return null;
  // tick có thể cũ hơn lúc nhận dữ liệu mới (bộ đếm chưa chạy lại): lấy mốc muộn hơn
  return Math.max(tick, receivedAt) + (server - receivedAt);
}

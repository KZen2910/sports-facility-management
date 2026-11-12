"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { addDays, MAX_DAYS_AHEAD, searchWithDate } from "./dates";
import { isBadRequest, serverTodayFrom } from "./errors";
import { useToday } from "./use-today";

// Ngày đang xem của "Lịch sân" (design venue-browse 4.4) và cách phục hồi khi API báo ngày sai.
// - Ngày mở trang: ?date= nếu nằm trong 14 ngày, sai / ngoài khoảng → hôm nay VN.
// - Đổi ngày: replaceState giữ các tham số khác trên URL (không tải lại, không thêm lịch sử).
// - API trả 400 cho ngày (đồng hồ máy khách lệch, trang mở qua nửa đêm): chuyển về "hôm nay" theo
//   `details.today` của API nếu có (gợi ý 14), không có thì theo đồng hồ máy khách. Chỉ chuyển khi
//   đích khác ngày đang xem nên không lặp: đích cũng lỗi thì hiện khối lỗi.

/** "Hôm nay" API báo, gắn với "hôm nay" của máy khách lúc nhận (máy khách sang ngày mới thì bỏ). */
type ServerToday = { today: string; clientToday: string };

const replaceUrlDate = (pathname: string, date: string | null) => {
  const { search, hash } = window.location;
  window.history.replaceState(null, "", `${pathname}${searchWithDate(search, date)}${hash}`);
};

export function useDateRecovery() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const clientToday = useToday();
  const [server, setServer] = useState<ServerToday | null>(null);
  const today = server !== null && server.clientToday === clientToday ? server.today : clientToday;

  const dates = useMemo(
    () => Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)),
    [today],
  );

  // Ngày người dùng chọn (hoặc ?date= lúc mở trang); null = hôm nay.
  const [chosen, setChosen] = useState<string | null>(() => searchParams.get("date"));
  const date = chosen !== null && dates.includes(chosen) ? chosen : today;

  const changeDate = (next: string) => {
    setChosen(next);
    replaceUrlDate(pathname, next);
  };

  // Số lần đã phục hồi: effect bên dưới bỏ ?date= khỏi URL sau mỗi lần (không đổi URL khi render).
  const [recoveries, setRecoveries] = useState(0);
  useEffect(() => {
    if (recoveries > 0) replaceUrlDate(pathname, null);
  }, [recoveries, pathname]);

  /**
   * Gọi khi render, sau khi có lỗi của truy vấn lưới. Lỗi ngày (400) và đích khác ngày đang xem →
   * đổi state ngay trong render (mẫu "điều chỉnh state theo dữ liệu mới" của React) và trả true để
   * nơi gọi hiện skeleton; lần render sau truy vấn ngày mới không còn lỗi này nên không lặp.
   */
  const recover = (error: unknown): boolean => {
    if (!isBadRequest(error)) return false;
    const serverToday = serverTodayFrom(error);
    const target = serverToday ?? today;
    if (target === date) return false;
    if (serverToday !== null && serverToday !== today) {
      setServer({ today: serverToday, clientToday });
    }
    setChosen(null);
    setRecoveries((n) => n + 1);
    return true;
  };

  return { today, dates, date, isToday: date === today, changeDate, recover };
}

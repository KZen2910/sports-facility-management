import { formatDateTimeVn, formatDayMonth, formatTimeRange, formatVnd } from "@/lib/format";
import { priceDiffers } from "./move";
import type { AdminBookingDetail, MoveHistoryItem, MoveSpot } from "./types";

// Lịch sử của một đơn trong bảng chi tiết (design 4.3, AC-02.1, BR-08). Giờ theo VN ở mọi TZ máy.
//   "Đặt lúc 10:15 20/11/2026"
//   "Nhận sân lúc 17:52 28/11/2026 bởi Trần Thị B" (tài khoản đã xoá → bỏ "bởi …")
//   "Huỷ lúc … bởi Khách" / "… bởi Quản lý <tên> – Lý do: …" / không tên → "… bởi Quản lý"
//   "Dời lúc 10:05 07/12/2026 bởi Quản lý An: Sân 1 · 09/12 18:00 – 19:30 → Sân 2 · 10/12 18:00 – 19:30
//    · 300.000 ₫ → 330.000 ₫" và "Hoàn tác dời lúc …" (admin-calendar-dnd AC-05.1), trộn theo thời gian.

type HistorySource = Pick<
  AdminBookingDetail,
  | "createdAt"
  | "checkedInAt"
  | "checkedInBy"
  | "cancelledAt"
  | "cancelledBy"
  | "cancelReason"
  | "cancelledByUser"
> &
  Partial<Pick<AdminBookingDetail, "moves">>;

function cancelLine(b: HistorySource & { cancelledAt: string }): string {
  const at = `Huỷ lúc ${formatDateTimeVn(b.cancelledAt)}`;
  if (b.cancelledBy === "CUSTOMER") return `${at} bởi Khách`;
  if (b.cancelledBy === "ADMIN") {
    const who = b.cancelledByUser ? `Quản lý ${b.cancelledByUser.name}` : "Quản lý";
    return b.cancelReason ? `${at} bởi ${who} – Lý do: ${b.cancelReason}` : `${at} bởi ${who}`;
  }
  return at;
}

const spotText = (s: MoveSpot) =>
  `${s.courtName} · ${formatDayMonth(s.startAt)} ${formatTimeRange(s.startAt, s.endAt)}`;

function moveLine(m: MoveHistoryItem): string {
  const head = m.kind === "UNDO" ? "Hoàn tác dời" : "Dời";
  const who = m.actor ? `Quản lý ${m.actor.name}` : "Quản lý";
  const price = priceDiffers(m.from.totalPrice, m.to.totalPrice)
    ? `${formatVnd(m.from.totalPrice)} → ${formatVnd(m.to.totalPrice)}`
    : formatVnd(m.to.totalPrice);
  return `${head} lúc ${formatDateTimeVn(m.at)} bởi ${who}: ${spotText(m.from)} → ${spotText(m.to)} · ${price}`;
}

export function historyLines(b: HistorySource): string[] {
  const entries: Array<{ at: string; text: string }> = [
    { at: b.createdAt, text: `Đặt lúc ${formatDateTimeVn(b.createdAt)}` },
  ];
  for (const m of b.moves ?? []) entries.push({ at: m.at, text: moveLine(m) });
  if (b.checkedInAt) {
    const at = `Nhận sân lúc ${formatDateTimeVn(b.checkedInAt)}`;
    entries.push({
      at: b.checkedInAt,
      text: b.checkedInBy ? `${at} bởi ${b.checkedInBy.name}` : at,
    });
  }
  if (b.cancelledAt) {
    entries.push({ at: b.cancelledAt, text: cancelLine({ ...b, cancelledAt: b.cancelledAt }) });
  }
  // Sort ổn định: cùng thời điểm giữ thứ tự thêm vào
  return entries.sort((x, y) => Date.parse(x.at) - Date.parse(y.at)).map((e) => e.text);
}

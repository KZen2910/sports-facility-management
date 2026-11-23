import { formatDateTimeVn } from "@/lib/format";
import type { AdminBookingDetail } from "./types";

// Lịch sử của một đơn trong bảng chi tiết (design 4.3, AC-02.1, BR-08). Giờ theo VN ở mọi TZ máy.
//   "Đặt lúc 10:15 20/11/2026"
//   "Nhận sân lúc 17:52 28/11/2026 bởi Trần Thị B" (tài khoản đã xoá → bỏ "bởi …")
//   "Huỷ lúc … bởi Khách" / "… bởi Quản lý <tên> – Lý do: …" / không tên → "… bởi Quản lý"

type HistorySource = Pick<
  AdminBookingDetail,
  | "createdAt"
  | "checkedInAt"
  | "checkedInBy"
  | "cancelledAt"
  | "cancelledBy"
  | "cancelReason"
  | "cancelledByUser"
>;

function cancelLine(b: HistorySource & { cancelledAt: string }): string {
  const at = `Huỷ lúc ${formatDateTimeVn(b.cancelledAt)}`;
  if (b.cancelledBy === "CUSTOMER") return `${at} bởi Khách`;
  if (b.cancelledBy === "ADMIN") {
    const who = b.cancelledByUser ? `Quản lý ${b.cancelledByUser.name}` : "Quản lý";
    return b.cancelReason ? `${at} bởi ${who} – Lý do: ${b.cancelReason}` : `${at} bởi ${who}`;
  }
  return at;
}

export function historyLines(b: HistorySource): string[] {
  const lines = [`Đặt lúc ${formatDateTimeVn(b.createdAt)}`];
  if (b.checkedInAt) {
    const at = `Nhận sân lúc ${formatDateTimeVn(b.checkedInAt)}`;
    lines.push(b.checkedInBy ? `${at} bởi ${b.checkedInBy.name}` : at);
  }
  if (b.cancelledAt) lines.push(cancelLine({ ...b, cancelledAt: b.cancelledAt }));
  return lines;
}

import { formatDateTimeVn, formatDayMonth, formatTimeRange, formatVnd } from "@/lib/format";
import { priceDiffers } from "./move";
import type { AdminBookingDetail, MoveHistoryItem, MoveSpot, StatusEventItem } from "./types";

// Lịch sử của một đơn trong bảng chi tiết (design 4.3, AC-02.1, BR-08). Giờ theo VN ở mọi TZ máy.
//   "Đặt lúc 10:15 20/11/2026"
//   "Nhận sân lúc 17:52 28/11/2026 bởi Trần Thị B" (tài khoản đã xoá → bỏ "bởi …")
//   "Huỷ lúc … bởi Khách" / "… bởi Quản lý <tên> – Lý do: …" / không tên → "… bởi Quản lý"
//   "Dời lúc 10:05 07/12/2026 bởi Quản lý An: Sân 1 · 09/12 18:00 – 19:30 → Sân 2 · 10/12 18:00 – 19:30
//    · 300.000 ₫ → 330.000 ₫" và "Hoàn tác dời lúc …" (admin-calendar-dnd AC-05.1), trộn theo thời gian.
//   ux-power BR-16: dòng huỷ / hoàn tác huỷ / check-in / hoàn tác check-in lấy từ `statusEvents` (đủ
//   mọi lần, theo `id`); đơn cũ chưa có sự kiện (huỷ / nhận sân trước bước 23) vẫn hiện từ các cột
//   của đơn như trước.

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
  Partial<Pick<AdminBookingDetail, "moves" | "statusEvents">>;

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

const ROLE_LABEL = { CUSTOMER: "Khách", STAFF: "Nhân viên", ADMIN: "Quản lý" } as const;
/** Khi không còn tên (tài khoản đã xoá): gọi theo vai trò, viết thường ("bởi khách hàng"). */
const ROLE_ONLY = { CUSTOMER: "khách hàng", STAFF: "nhân viên", ADMIN: "quản lý" } as const;

/**
 * "Quản lý An" / "Nhân viên B" / "Khách"; không tên → theo vai trò ("khách hàng", "nhân viên", "quản
 * lý"). Không có `actor` (dữ liệu cũ) → "" (bỏ vế "bởi …"), KHÔNG đoán vai trò.
 */
function actorText(event: StatusEventItem): string {
  const actor = event.actor;
  if (!actor) return "";
  if (actor.role === "CUSTOMER" && actor.name) return "Khách";
  if (!actor.name) return ROLE_ONLY[actor.role];
  return `${ROLE_LABEL[actor.role]} ${actor.name}`;
}

const EVENT_HEAD: Readonly<Record<StatusEventItem["kind"], string>> = {
  CANCEL: "Huỷ",
  UNCANCEL: "Hoàn tác huỷ",
  CHECK_IN: "Nhận sân",
  UNDO_CHECK_IN: "Hoàn tác check-in",
};

function statusEventLine(event: StatusEventItem): string {
  const at = `${EVENT_HEAD[event.kind]} lúc ${formatDateTimeVn(event.at)}`;
  const who = actorText(event);
  const head = who ? `${at} bởi ${who}` : at;
  // Lý do chỉ có ở dòng huỷ hộ của Quản lý
  return event.kind === "CANCEL" && event.reason ? `${head} – Lý do: ${event.reason}` : head;
}

type Entry = { at: string; text: string; id?: number };

export function historyLines(b: HistorySource): string[] {
  const entries: Entry[] = [{ at: b.createdAt, text: `Đặt lúc ${formatDateTimeVn(b.createdAt)}` }];
  for (const m of b.moves ?? []) entries.push({ at: m.at, text: moveLine(m) });
  const events = b.statusEvents ?? [];
  for (const e of events) entries.push({ at: e.at, text: statusEventLine(e), id: e.id });
  const hasCancelEvent = events.some((e) => e.kind === "CANCEL");
  const hasCheckInEvent = events.some((e) => e.kind === "CHECK_IN");
  if (b.checkedInAt && !hasCheckInEvent) {
    const at = `Nhận sân lúc ${formatDateTimeVn(b.checkedInAt)}`;
    entries.push({
      at: b.checkedInAt,
      text: b.checkedInBy ? `${at} bởi ${b.checkedInBy.name}` : at,
    });
  }
  if (b.cancelledAt && !hasCancelEvent) {
    entries.push({ at: b.cancelledAt, text: cancelLine({ ...b, cancelledAt: b.cancelledAt }) });
  }
  // Theo thời gian; cùng thời điểm: sự kiện trạng thái theo `id`, còn lại giữ thứ tự thêm vào (sort ổn định)
  return entries
    .sort((x, y) => {
      const diff = Date.parse(x.at) - Date.parse(y.at);
      if (diff !== 0) return diff;
      return x.id !== undefined && y.id !== undefined ? x.id - y.id : 0;
    })
    .map((e) => e.text);
}

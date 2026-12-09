import type { AdminCalendar } from "@/features/admin-bookings/types";
import type { MyBooking, MyBookingTab, MyBookingsResponse } from "@/features/my-bookings/types";
import type { StaffSchedule } from "@/features/staff-schedule/types";
import type { BookingStatus, StatusAction } from "./types";

// Lớp phủ lạc quan theo mutation (design ux-power 4.1, TL cập nhật lạc quan). Hàm thuần: nhận dữ liệu
// của máy chủ + bản đồ "đơn nào đang chờ đổi sang trạng thái nào", trả bản hiển thị. KHÔNG sửa cache:
// lỗi hay xong thì mutation hết `pending`, lớp phủ biến mất, giao diện tự về dữ liệu máy chủ (BR-11);
// lần tự làm mới của /staff đè dữ liệu mới lên, lớp phủ vẫn áp trên cùng (AC-04.5).

/** Đơn → trạng thái hiển thị khi mutation còn chờ. */
export type PendingStatusMap = ReadonlyMap<number, BookingStatus>;

export const NO_PENDING: PendingStatusMap = new Map();

/** Một mutation đang chờ, đã rút gọn (đủ để dựng bản đồ). */
export type PendingEntry = {
  action: StatusAction;
  bookingId: number;
  /** Chỉ có với `cancel-undo`: trạng thái trước khi huỷ. */
  restoreStatus?: BookingStatus;
  /** Chỉ có với `cancel-undo`: ảnh chụp thẻ trước khi huỷ (dạng tuỳ nơi gọi), để lớp phủ chèn lại thẻ. */
  snapshot?: unknown;
  /** `state.submittedAt` của mutation: cùng một đơn có hai mutation chờ thì cái gửi sau thắng. */
  submittedAt: number;
};

/** Trạng thái hiển thị của một mutation đang chờ. */
export function pendingTarget(
  entry: Pick<PendingEntry, "action" | "restoreStatus">,
): BookingStatus {
  switch (entry.action) {
    case "cancel":
      return "CANCELLED";
    case "cancel-undo":
      return entry.restoreStatus ?? "CONFIRMED";
    case "check-in":
      return "CHECKED_IN";
    case "check-in-undo":
      return "CONFIRMED";
  }
}

/** Gộp các mutation đang chờ thành bản đồ; cùng đơn: `submittedAt` lớn hơn thắng. */
export function buildPendingMap(entries: readonly PendingEntry[]): PendingStatusMap {
  if (entries.length === 0) return NO_PENDING;
  const map = new Map<number, BookingStatus>();
  [...entries]
    .sort((a, b) => a.submittedAt - b.submittedAt)
    .forEach((entry) => map.set(entry.bookingId, pendingTarget(entry)));
  return map;
}

type WithStatus = { id: number; status: BookingStatus };

/** Phủ trạng thái lên danh sách đơn; đơn không có trong `pending` giữ nguyên; không sửa mảng gốc. */
export function applyPendingStatus<T extends WithStatus>(
  items: readonly T[],
  pending: PendingStatusMap,
): T[] {
  if (pending.size === 0) return [...items];
  return items.map((item) => {
    const status = pending.get(item.id);
    return status === undefined || status === item.status ? item : { ...item, status };
  });
}

/** Phủ lên MỘT đơn (chi tiết, thẻ kết quả quét); `null` giữ `null`. */
export function applyPendingToOne<T extends WithStatus>(
  item: T | null,
  pending: PendingStatusMap,
): T | null {
  if (item === null) return null;
  const status = pending.get(item.id);
  return status === undefined || status === item.status ? item : { ...item, status };
}

/** Chi tiết đơn của Quản lý: đơn đang huỷ thì ẩn luôn nút "Huỷ đơn" / "Dời đơn". */
export function applyPendingToDetail<
  T extends WithStatus & { cancellable: boolean; movable: boolean },
>(item: T, pending: PendingStatusMap): T {
  const status = pending.get(item.id);
  if (status === undefined || status === item.status) return item;
  const blocked = status === "CANCELLED" || status === "CHECKED_IN";
  return {
    ...item,
    status,
    cancellable: blocked ? false : item.cancellable,
    movable: blocked ? false : item.movable,
  };
}

const isMoney = (value: string): boolean => /^\d+$/.test(value);

/** Tổng tiền (chuỗi nguyên) trừ đi `price`; sai dạng thì giữ nguyên chuỗi cũ. */
function subtractMoney(total: string, price: string): string {
  if (!isMoney(total) || !isMoney(price)) return total;
  const result = BigInt(total) - BigInt(price);
  return (result < BigInt(0) ? BigInt(0) : result).toString();
}

/**
 * Lịch sân nhân viên: phủ trạng thái lên từng khối và chỉnh "Đã nhận sân x/y" theo hiệu số, nên số
 * liệu luôn khớp khối đang hiện (kể cả khi dữ liệu mới về giữa chừng).
 */
export function applyPendingToSchedule(
  schedule: StaffSchedule,
  pending: PendingStatusMap,
): StaffSchedule {
  if (pending.size === 0) return schedule;
  let delta = 0;
  let changed = false;
  const courts = schedule.courts.map((court) => ({
    ...court,
    bookings: court.bookings.map((booking) => {
      const status = pending.get(booking.id);
      if (status === undefined || status === booking.status) return booking;
      changed = true;
      delta += (status === "CHECKED_IN" ? 1 : 0) - (booking.status === "CHECKED_IN" ? 1 : 0);
      return { ...booking, status };
    }),
  }));
  if (!changed) return schedule;
  return {
    ...schedule,
    courts,
    summary: { ...schedule.summary, checkedIn: Math.max(0, schedule.summary.checkedIn + delta) },
  };
}

/**
 * Lịch tuần của Quản lý: đơn đang huỷ ẩn khỏi lưới ngay (API lịch không trả đơn đã huỷ); tổng số, "Đã
 * nhận sân" và "Tạm tính" trừ theo. Đơn đang hoàn tác huỷ chưa có trong dữ liệu nên chờ tải lại.
 */
export function applyPendingToCalendar(
  calendar: AdminCalendar,
  pending: PendingStatusMap,
): AdminCalendar {
  if (pending.size === 0) return calendar;
  let total = 0;
  let checkedIn = 0;
  let amount = calendar.summary.totalAmount;
  let changed = false;
  const courts = calendar.courts.map((court) => ({
    ...court,
    bookings: court.bookings.flatMap((booking) => {
      const status = pending.get(booking.id);
      if (status === undefined || status === booking.status) return [booking];
      changed = true;
      if (status === "CANCELLED") {
        total -= 1;
        amount = subtractMoney(amount, booking.totalPrice);
        if (booking.status === "CHECKED_IN") checkedIn -= 1;
        return [];
      }
      checkedIn += (status === "CHECKED_IN" ? 1 : 0) - (booking.status === "CHECKED_IN" ? 1 : 0);
      return [{ ...booking, status }];
    }),
  }));
  if (!changed) return calendar;
  return {
    ...calendar,
    courts,
    summary: {
      total: Math.max(0, calendar.summary.total + total),
      checkedIn: Math.max(0, calendar.summary.checkedIn + checkedIn),
      totalAmount: amount,
    },
  };
}

/** Thẻ "Đơn của tôi" có đủ trường để lớp phủ dùng (sắp xếp, hiện); khác dạng thì bỏ qua. */
export function isMyBookingCard(value: unknown): value is MyBooking {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<Record<keyof MyBooking, unknown>>;
  return (
    typeof v.id === "number" &&
    typeof v.startAt === "string" &&
    typeof v.venue === "object" &&
    v.venue !== null &&
    typeof v.court === "object" &&
    v.court !== null
  );
}

/** Thẻ đã chụp của các hoàn tác huỷ đang chờ (`cancel-undo` có `snapshot` hợp lệ); cùng đơn: gửi sau thắng. */
export function buildPendingRestores(entries: readonly PendingEntry[]): MyBooking[] {
  const byId = new Map<number, MyBooking>();
  [...entries]
    .sort((a, b) => a.submittedAt - b.submittedAt)
    .forEach((entry) => {
      if (entry.action === "cancel-undo" && isMyBookingCard(entry.snapshot)) {
        byId.set(entry.bookingId, entry.snapshot);
      } else {
        byId.delete(entry.bookingId);
      }
    });
  return [...byId.values()];
}

/** Thứ tự tab "Sắp tới": giờ bắt đầu tăng dần, cùng giờ thì mã đơn tăng dần (như API). */
const upcomingBefore = (a: MyBooking, b: MyBooking): boolean => {
  const diff = Date.parse(a.startAt) - Date.parse(b.startAt);
  return diff !== 0 ? diff < 0 : a.id < b.id;
};

/**
 * "Đơn của tôi": đơn đang huỷ rời tab "Sắp tới" ngay, đơn đang hoàn tác huỷ rời tab "Đã huỷ"; tổng số
 * của tab đổi theo số thẻ đã rời / vào. Tab "Đã qua" không đổi.
 *
 * `restores` = ảnh chụp thẻ của các hoàn tác huỷ đang chờ: ở tab "Sắp tới" thẻ được chèn lại đúng thứ
 * tự và tổng cộng lại NGAY (trên mạng chậm, toast "Đã hoàn tác" không hiện trước thẻ). Thẻ thuộc trang
 * khác (trước / sau trang đang xem) chỉ làm tổng tăng.
 */
export function applyPendingToMyBookings(
  response: MyBookingsResponse,
  tab: MyBookingTab,
  pending: PendingStatusMap,
  restores: readonly MyBooking[] = [],
): MyBookingsResponse {
  if (pending.size === 0 || tab === "past") return response;
  const keep = (booking: MyBooking): boolean => {
    const status = pending.get(booking.id);
    if (status === undefined) return true;
    return tab === "upcoming" ? status !== "CANCELLED" : status === "CANCELLED";
  };
  const data = response.data.filter(keep);
  let total = response.meta.total - (response.data.length - data.length);
  if (tab === "upcoming") {
    const { page, pageSize, totalPages } = response.meta;
    for (const snapshot of restores) {
      const status = pending.get(snapshot.id);
      if (status === undefined || status === "CANCELLED") continue;
      if (response.data.some((item) => item.id === snapshot.id)) continue;
      total += 1;
      const card: MyBooking = { ...snapshot, status };
      let index = data.findIndex((item) => upcomingBefore(card, item));
      if (index === -1) index = data.length;
      if (index === 0 && data.length > 0 && page > 1) continue; // thuộc trang trước
      if (index === data.length && data.length >= pageSize && page < totalPages) continue; // trang sau
      data.splice(index, 0, card);
      if (data.length > pageSize) data.pop();
    }
  }
  if (total === response.meta.total && data.length === response.data.length) return response;
  return { data, meta: { ...response.meta, total: Math.max(0, total) } };
}

/** Lọc theo trạng thái của `/admin/bookings`: đơn đổi sang trạng thái khác bộ lọc thì ẩn, tổng trừ theo. */
export function applyPendingToAdminList<T extends WithStatus, M extends { total: number }>(
  response: { data: T[]; meta: M },
  filter: BookingStatus | undefined,
  pending: PendingStatusMap,
): { data: T[]; meta: M } {
  if (pending.size === 0) return response;
  // Chỉ gỡ đơn mà lớp phủ vừa đổi sang trạng thái khác bộ lọc (đơn không bị đổi giữ nguyên)
  const data = applyPendingStatus(response.data, pending).filter(
    (item) => filter === undefined || pending.get(item.id) === undefined || item.status === filter,
  );
  const removed = response.data.length - data.length;
  if (removed === 0) return { ...response, data };
  return { data, meta: { ...response.meta, total: Math.max(0, response.meta.total - removed) } };
}

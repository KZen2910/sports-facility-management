import type { Prisma } from "../../generated/prisma/client";
import type { BookingStatus, CancelActor } from "../../generated/prisma/enums";
import { type DemoViewer, NOT_DEMO, hidesContactOf } from "../../lib/demoViewer";
import { escapeLike } from "../../lib/like";
import { maskEmail, maskPhone } from "../../lib/maskContact";
import {
  addDaysToDateString,
  diffMinutes,
  fromDbDate,
  minutesToHhmm,
  sessionIndex,
  toDbDate,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
} from "../../utils/time";
import { adminCancelPolicy } from "../bookings/booking.cancel.rules";
import type { MoveHistoryItem } from "../bookings/booking.move.view";
import type { StatusEventItem } from "../bookings/booking.undo.read";

// Hàm thuần của admin-bookings (design 2.2). Không đọc DB, không phụ thuộc TZ của máy chạy: mọi
// phép tính ngày đi qua các hàm ngày VN của utils/time (chỉ Date.UTC / getUTC*).

const DAY_MS = 24 * 60 * 60_000;
export const DEFAULT_SPAN_DAYS = 6; // thiếu một đầu → khoảng 7 ngày

// ----- Ngày, tuần theo lịch VN -----

// Số ngày tính cả hai đầu: ("2026-11-23", "2027-02-22") → 92
export const rangeDays = (from: string, to: string): number =>
  Math.round((toDbDate(to).getTime() - toDbDate(from).getTime()) / DAY_MS) + 1;

// Khoảng ngày sau khi điền mặc định (design 2.3 bước 1, Q-QA-02). `today` = ngày VN của `now`.
export const resolveRange = (
  from: string | undefined,
  to: string | undefined,
  today: string,
): { from: string; to: string } => {
  if (from !== undefined && to !== undefined) return { from, to };
  if (from !== undefined) return { from, to: addDaysToDateString(from, DEFAULT_SPAN_DAYS) };
  if (to !== undefined) return { from: addDaysToDateString(to, -DEFAULT_SPAN_DAYS), to };
  return { from: today, to: addDaysToDateString(today, DEFAULT_SPAN_DAYS) };
};

// 7 ngày của tuần và khoảng [00:00 VN Thứ Hai, 00:00 VN Thứ Hai tuần sau) dạng UTC. VN không có giờ
// mùa hè nên lt = gte + 7 × 24 giờ.
export const weekRange = (weekStart: string): { days: string[]; gte: Date; lt: Date } => {
  const gte = vietnamDayStartUtc(weekStart);
  return {
    days: Array.from({ length: 7 }, (_, k) => addDaysToDateString(weekStart, k)),
    gte,
    lt: new Date(gte.getTime() + 7 * DAY_MS),
  };
};

// ----- Tìm khách (Q7, Q-QA-03) -----

// `q` đã qua normalizeSearch. text: thoát % _ \ cho LIKE (họ tên, email). phoneDigits: bỏ dấu cách,
// ".", "-"; "+84…" (phần sau là chữ số) → "0…"; đúng 11 chữ số "84xxxxxxxxx" → "0…"; còn lại chuỗi
// ≥ 2 chữ số giữ nguyên ("84912" tìm đúng "84912"); không phải chữ số → null (không tìm theo số).
export const customerSearch = (q: string): { text: string; phoneDigits: string | null } => {
  const s = q.replace(/[ .-]/g, "");
  let phoneDigits: string | null = null;
  if (/^\+84\d+$/.test(s)) phoneDigits = `0${s.slice(3)}`;
  else if (/^84\d{9}$/.test(s)) phoneDigits = `0${s.slice(2)}`;
  else if (/^\d{2,}$/.test(s)) phoneDigits = s;
  return { text: escapeLike(q), phoneDigits };
};

// ----- Item danh sách (design 2.3) -----

// KHÔNG email (chỉ ở chi tiết, TL-13), passwordHash, tokenVersion, cancelReason, id người.
// `userId` chỉ đọc để biết khách có phải tài khoản seed (che liên hệ với người xem demo – C-1); KHÔNG
// trả về client.
export const adminBookingSelect = {
  id: true,
  userId: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  status: true,
  createdAt: true,
  court: {
    select: {
      id: true,
      name: true,
      isActive: true,
      sport: { select: { id: true, name: true } },
      venue: { select: { id: true, slug: true, name: true, isActive: true } },
    },
  },
  user: { select: { name: true, phone: true } },
  recurring: { select: { id: true, weeks: true, startDate: true } },
} as const satisfies Prisma.BookingSelect;

export type AdminBookingRow = Prisma.BookingGetPayload<{ select: typeof adminBookingSelect }>;

export type AdminBookingItem = {
  id: number;
  date: string; // ngày VN của startAt
  startAt: string;
  endAt: string;
  startTime: string; // "HH:mm" giờ VN
  endTime: string; // "24:00" khi kết thúc nửa đêm (ADR-0004)
  status: BookingStatus;
  totalPrice: string; // chuỗi Decimal VND
  createdAt: string;
  venue: { id: number; slug: string; name: string; isActive: boolean };
  court: { id: number; name: string; isActive: boolean };
  sport: { id: number; name: string };
  // contactMasked: true khi người xem là tài khoản demo và khách không phải tài khoản seed (C-1):
  // phone đã che ("09******12"), web KHÔNG tạo link tel: / mailto:
  customer: { name: string; phone: string | null; contactMasked: boolean };
  recurring: { id: number; index: number; weeks: number } | null;
};

// Đơn không vượt nửa đêm (ADR-0004): giờ kết thúc = giờ bắt đầu + độ dài, 1440 → "24:00"
const vnTimes = (startAt: Date, endAt: Date) => {
  const start = toVietnamParts(startAt).minuteOfDay;
  return {
    startTime: minutesToHhmm(start),
    endTime: minutesToHhmm(start + diffMinutes(startAt, endAt)),
  };
};

// Họ tên luôn hiện; số điện thoại che khi hidesContactOf (C-1)
const customerOf = (
  row: { userId: number; user: { name: string; phone: string | null } },
  viewer: DemoViewer,
): AdminBookingItem["customer"] => {
  const masked = hidesContactOf(viewer, row.userId);
  return {
    name: row.user.name,
    phone: masked ? maskPhone(row.user.phone) : row.user.phone,
    contactMasked: masked,
  };
};

export const toAdminBookingItem = (
  row: AdminBookingRow,
  viewer: DemoViewer = NOT_DEMO,
  // id đơn → ngày bắt đầu ban đầu của đơn định kỳ đã dời (TL-6, loadOriginStarts)
  originStarts: ReadonlyMap<number, Date> = new Map(),
): AdminBookingItem => ({
  id: row.id,
  date: vietnamDateString(row.startAt),
  startAt: row.startAt.toISOString(),
  endAt: row.endAt.toISOString(),
  ...vnTimes(row.startAt, row.endAt),
  status: row.status,
  totalPrice: row.totalPrice.toString(),
  createdAt: row.createdAt.toISOString(),
  venue: {
    id: row.court.venue.id,
    slug: row.court.venue.slug,
    name: row.court.venue.name,
    isActive: row.court.venue.isActive,
  },
  court: { id: row.court.id, name: row.court.name, isActive: row.court.isActive },
  sport: { id: row.court.sport.id, name: row.court.sport.name },
  customer: customerOf(row, viewer),
  recurring: row.recurring
    ? {
        id: row.recurring.id,
        // "Buổi k/n" theo ngày VN, không đổi khi buổi trước bị huỷ; theo ngày GỐC khi đã dời (TL-6)
        index: sessionIndex(
          fromDbDate(row.recurring.startDate),
          originStarts.get(row.id) ?? row.startAt,
        ),
        weeks: row.recurring.weeks,
      }
    : null,
});

// ----- Chi tiết (design 2.4) -----

export const adminBookingDetailSelect = {
  ...adminBookingSelect,
  checkedInAt: true,
  checkedInById: true,
  cancelledAt: true,
  cancelledBy: true,
  cancelReason: true,
  cancelledById: true,
  user: { select: { name: true, phone: true, email: true } },
  recurring: {
    select: {
      id: true,
      weeks: true,
      startDate: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
    },
  },
} as const satisfies Prisma.BookingSelect;

export type AdminBookingDetailRow = Prisma.BookingGetPayload<{
  select: typeof adminBookingDetailSelect;
}>;

// Số buổi của chuỗi còn huỷ được (cùng điều kiện với câu UPDATE huỷ chuỗi của Quản lý)
export type SeriesCancellable = { count: number; minStartAt: Date | null; maxStartAt: Date | null };

export type AdminBookingDetail = Omit<AdminBookingItem, "customer" | "recurring"> & {
  customer: { name: string; phone: string | null; email: string; contactMasked: boolean };
  checkedInAt: string | null;
  // Chỉ tên, KHÔNG id tài khoản (như staff T3). Id mồ côi (tài khoản đã xoá) → null (BR-08)
  checkedInBy: { name: string } | null;
  cancelledAt: string | null;
  cancelledBy: CancelActor | null;
  cancelReason: string | null;
  cancelledByUser: { name: string } | null;
  cancellable: boolean;
  // admin-calendar-dnd 2.9: nút "Dời đơn" chỉ hiện khi movable (đơn dời được VÀ người xem được phép:
  // Quản lý demo chỉ dời đơn của tài khoản seed); lịch sử dời theo thứ tự thời gian
  movable: boolean;
  moves: MoveHistoryItem[];
  // ux-power 2.9: lịch sử huỷ / hoàn tác huỷ / check-in / hoàn tác check-in, theo id tăng dần
  statusEvents: StatusEventItem[];
  recurring: {
    id: number;
    index: number;
    weeks: number;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    cancellableCount: number;
    cancellableFrom: string | null; // ngày VN, null khi cancellableCount = 0
    cancellableTo: string | null;
  } | null;
};

// Id người cần tra tên (check-in, huỷ hộ) – một câu IN, không lặp
export const personIdsOf = (
  row: Pick<AdminBookingDetailRow, "checkedInById" | "cancelledById">,
) => [...new Set([row.checkedInById, row.cancelledById].filter((x): x is number => x !== null))];

const named = (id: number | null, names: ReadonlyMap<number, string>): { name: string } | null => {
  if (id === null) return null;
  const name = names.get(id);
  return name === undefined ? null : { name };
};

// Phần thêm của dời đơn: `movable`, lịch sử, và ngày VN GỐC của buổi đã dời (TL-6: "Buổi k/n" tính
// theo ngày gốc, không đổi khi dời sang tuần khác)
export type MoveExtra = {
  movable: boolean;
  moves: MoveHistoryItem[];
  originStartAt: Date | null;
};
const NO_MOVE_EXTRA: MoveExtra = { movable: false, moves: [], originStartAt: null };

export const toAdminBookingDetail = (
  row: AdminBookingDetailRow,
  names: ReadonlyMap<number, string>,
  series: SeriesCancellable | null,
  now: Date,
  viewer: DemoViewer = NOT_DEMO,
  move: MoveExtra = NO_MOVE_EXTRA,
  statusEvents: StatusEventItem[] = [],
): AdminBookingDetail => {
  const item = toAdminBookingItem(row, viewer);
  const r = row.recurring;
  return {
    ...item,
    customer: {
      ...item.customer,
      email: item.customer.contactMasked ? maskEmail(row.user.email) : row.user.email,
    },
    checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
    checkedInBy: named(row.checkedInById, names),
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelledBy: row.cancelledBy,
    cancelReason: row.cancelReason,
    cancelledByUser: named(row.cancelledById, names),
    cancellable: adminCancelPolicy(row, now),
    movable: move.movable,
    moves: move.moves,
    statusEvents,
    recurring:
      r && item.recurring
        ? {
            ...item.recurring,
            index: sessionIndex(fromDbDate(r.startDate), move.originStartAt ?? row.startAt),
            dayOfWeek: r.dayOfWeek,
            startTime: r.startTime,
            endTime: r.endTime,
            cancellableCount: series?.count ?? 0,
            cancellableFrom:
              series && series.count > 0 && series.minStartAt
                ? vietnamDateString(series.minStartAt)
                : null,
            cancellableTo:
              series && series.count > 0 && series.maxStartAt
                ? vietnamDateString(series.maxStartAt)
                : null,
          }
        : null,
  };
};

import type { Prisma } from "../../generated/prisma/client";
import { BookingStatus } from "../../generated/prisma/enums";
import {
  diffMinutes,
  fromDbDate,
  hhmmToMinutes,
  sessionIndex,
  toVietnamParts,
  vietnamDateString,
  vietnamDayStartUtc,
  minutesToHhmm,
} from "../../utils/time";
import { byCourtOrder } from "../../lib/courtOrder";
import { type DemoViewer, NOT_DEMO, hidesContactOf } from "../../lib/demoViewer";
import { maskPhone } from "../../lib/maskContact";
import { checkInWindow } from "../bookings/booking.checkin.rules";

// Hàm thuần dựng dữ liệu lịch nhân viên (design staff-schedule 2.2, 2.3). Không đọc DB.

const DAY_MS = 24 * 60 * 60_000;

// "Hôm nay" = ngày lịch VN của `now` (BR-02): [00:00 VN, 24:00 VN) dạng UTC. Không phụ thuộc TZ máy.
export const todayRange = (now: Date): { date: string; from: Date; to: Date } => {
  const date = vietnamDateString(now);
  const from = vietnamDayStartUtc(date);
  return { date, from, to: new Date(from.getTime() + DAY_MS) };
};

type Span = { startAt: Date; endAt: Date };

// Phút VN bắt đầu / kết thúc của đơn. Đơn không vượt nửa đêm (ADR-0004) nên kết thúc = bắt đầu +
// độ dài; đơn kết thúc đúng nửa đêm cho 1440 ("24:00"), không phải 0.
const vnMinutes = (b: Span): { start: number; end: number } => {
  const start = toVietnamParts(b.startAt).minuteOfDay;
  return { start, end: start + diffMinutes(b.startAt, b.endAt) };
};

// [Q9] Lưới mở rộng giờ mở cửa cho đủ mọi đơn (cụm đổi giờ sau khi đặt). Đơn luôn ở mốc 30 phút
// nên biên vẫn chia hết cho SLOT_MINUTES.
export const gridBounds = (
  openTime: string,
  closeTime: string,
  bookings: readonly Span[],
): { start: number; end: number } => {
  let start = hhmmToMinutes(openTime);
  let end = hhmmToMinutes(closeTime);
  for (const b of bookings) {
    const m = vnMinutes(b);
    start = Math.min(start, m.start);
    end = Math.max(end, m.end);
  }
  return { start, end };
};

// Cột đọc cho mỗi đơn của lịch và của response check-in. KHÔNG email (BR-04, Q3). `userId` chỉ đọc
// để che số điện thoại khách thật với người xem là tài khoản demo (admin-bookings C-1); KHÔNG trả về.
export const staffBookingSelect = {
  id: true,
  userId: true,
  courtId: true,
  startAt: true,
  endAt: true,
  totalPrice: true,
  status: true,
  checkedInAt: true,
  checkedInById: true,
  user: { select: { name: true, phone: true } },
  recurring: { select: { weeks: true, startDate: true } },
} as const satisfies Prisma.BookingSelect;

export type StaffBookingRow = Prisma.BookingGetPayload<{ select: typeof staffBookingSelect }>;

export type StaffBookingItem = {
  id: number;
  startAt: string;
  endAt: string;
  startTime: string;
  endTime: string;
  status: BookingStatus;
  totalPrice: string;
  // contactMasked: true → phone đã che ("09******12"), web không tạo link tel: (C-1)
  customer: { name: string; phone: string | null; contactMasked: boolean };
  recurring: { index: number; weeks: number } | null;
  checkIn: { opensAt: string; closesAt: string };
  checkedInAt: string | null;
  // Chỉ tên người check-in, KHÔNG id tài khoản (review bảo mật T3: không lộ users.id)
  checkedInBy: { name: string } | null;
};

// Id người check-in cần tra tên (một câu IN, design 2.3 bước 3)
export const checkerIdsOf = (rows: readonly StaffBookingRow[]): number[] => [
  ...new Set(rows.flatMap((r) => (r.checkedInById === null ? [] : [r.checkedInById]))),
];

// Đầu vào của loadOriginStarts (TL-6: "Buổi k/n" theo ngày gốc của buổi định kỳ đã dời)
export const originInputOf = (row: StaffBookingRow) => ({
  id: row.id,
  courtId: row.courtId,
  startAt: row.startAt,
  isRecurring: row.recurring !== null,
});

// `checkerNames`: id → tên của tài khoản còn tồn tại. Id mồ côi (tài khoản đã xoá, cột không khoá
// ngoại – TL-3) → checkedInBy null.
export const toStaffBookingItem = (
  row: StaffBookingRow,
  checkerNames: ReadonlyMap<number, string>,
  viewer: DemoViewer = NOT_DEMO,
  // id đơn → ngày bắt đầu ban đầu của đơn định kỳ đã dời (TL-6, loadOriginStarts)
  originStarts: ReadonlyMap<number, Date> = new Map(),
): StaffBookingItem => {
  const { start, end } = vnMinutes(row);
  const masked = hidesContactOf(viewer, row.userId);
  const window = checkInWindow(row.startAt, row.endAt);
  const checkerName = row.checkedInById === null ? undefined : checkerNames.get(row.checkedInById);
  return {
    id: row.id,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    startTime: minutesToHhmm(start),
    endTime: minutesToHhmm(end),
    status: row.status,
    totalPrice: row.totalPrice.toString(),
    customer: {
      name: row.user.name,
      phone: masked ? maskPhone(row.user.phone) : row.user.phone,
      contactMasked: masked,
    },
    recurring: row.recurring
      ? {
          index: sessionIndex(
            fromDbDate(row.recurring.startDate),
            originStarts.get(row.id) ?? row.startAt,
          ),
          weeks: row.recurring.weeks,
        }
      : null,
    checkIn: { opensAt: window.opensAt.toISOString(), closesAt: window.closesAt.toISOString() },
    checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
    checkedInBy: checkerName !== undefined ? { name: checkerName } : null,
  };
};

export type StaffCourtSchedule = {
  id: number;
  name: string;
  isActive: boolean;
  sport: { id: number; name: string };
  bookings: StaffBookingItem[];
};

// Sân con của cụm như câu đọc của lịch trả về
export type StaffCourtRow = {
  id: number;
  name: string;
  isActive: boolean;
  sport: { id: number; name: string };
};

// Gom đơn theo sân (giữ thứ tự của `rows` – câu đọc đã sắp startAt, id), chỉ hiện sân đang hoạt động
// + sân ngừng có đơn hôm nay (BR-10, Q10), sắp theo byCourtOrder. Đơn của sân không có trong
// `courts` bị bỏ (không thể xảy ra vì câu đọc lọc court_id IN sân của cụm).
export const buildCourts = (
  courts: readonly StaffCourtRow[],
  rows: readonly StaffBookingRow[],
  checkerNames: ReadonlyMap<number, string>,
  viewer: DemoViewer = NOT_DEMO,
  originStarts: ReadonlyMap<number, Date> = new Map(),
): StaffCourtSchedule[] => {
  const byCourt = new Map<number, StaffBookingItem[]>();
  for (const row of rows) {
    const list = byCourt.get(row.courtId) ?? [];
    list.push(toStaffBookingItem(row, checkerNames, viewer, originStarts));
    byCourt.set(row.courtId, list);
  }
  return courts
    .filter((c) => c.isActive || byCourt.has(c.id))
    .sort(byCourtOrder)
    .map((c) => ({
      id: c.id,
      name: c.name,
      isActive: c.isActive,
      sport: { id: c.sport.id, name: c.sport.name },
      bookings: byCourt.get(c.id) ?? [],
    }));
};

// BR-11: total = mọi đơn trả về (đã lọc CANCELLED ở câu đọc), checkedIn = số đơn CHECKED_IN
export const summarize = (
  bookings: ReadonlyArray<{ status: BookingStatus }>,
): { total: number; checkedIn: number } => ({
  total: bookings.length,
  checkedIn: bookings.filter((b) => b.status === BookingStatus.CHECKED_IN).length,
});

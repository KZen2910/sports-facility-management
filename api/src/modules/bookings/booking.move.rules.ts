import type { BookingStatus } from "../../generated/prisma/enums";
import { conflict, unprocessable } from "../../lib/errors";
import {
  MINUTE_MS,
  addDaysToDateString,
  hhmmToMinutes,
  overlaps,
  toVietnamParts,
  vietnamDateString,
} from "../../utils/time";
import { CANCELLABLE_STATUSES } from "./booking.cancel.rules";
import { assertWithinOpeningHours, pastTime } from "./booking.rules";

// Quy tắc thuần của dời đơn (design admin-calendar-dnd 2.1, BR-01, BR-03, BR-04, BR-08). Không đọc
// DB, không phụ thuộc TZ của máy chạy: mọi phép tính ngày / phút đi qua utils/time (giờ VN = UTC+7).

// Đơn dời được: PENDING / CONFIRMED (cùng nhóm với huỷ) và chưa bắt đầu
export const MOVABLE_STATUSES: BookingStatus[] = CANCELLABLE_STATUSES;
export const MOVE_STEP_MINUTES = 30;
export const MOVE_WINDOW_DAYS = 84; // 12 tuần, khớp chuỗi định kỳ dài nhất (Q4)
export const UNDO_UI_MS = 15_000; // toast "Hoàn tác" trên giao diện (Q5)
export const UNDO_SERVER_MS = 30_000; // máy chủ nhận hoàn tác tới 30 giây (bù mạng chậm)
export const RESCHEDULE_EMAIL_DELAY_MS = 45_000; // 30 giây hạn hoàn tác + 15 giây chờ commit (TL-4)

// --- Lỗi nghiệp vụ (bảng mã lỗi design 2.2) -----------------------------------------------------

export const bookingChanged = () =>
  conflict("BOOKING_CHANGED", "Đơn vừa được thay đổi, lịch đã được tải lại");
export const bookingConflict = () =>
  conflict("BOOKING_CONFLICT", "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác");
export const undoConflict = () =>
  conflict("BOOKING_CONFLICT", "Không hoàn tác được: khung giờ cũ vừa có người đặt");
export const bookingNotMovable = () =>
  unprocessable("BOOKING_NOT_MOVABLE", "Đơn này không thể dời");
export const noChange = () => unprocessable("NO_CHANGE", "Đơn đã ở đúng sân và giờ này");
export const courtNotInVenue = () =>
  unprocessable("COURT_NOT_IN_VENUE", "Chỉ dời được sang sân trong cùng cụm");
export const sportMismatch = () =>
  unprocessable("SPORT_MISMATCH", "Chỉ dời được sang sân cùng môn");
export const outOfMoveWindow = () =>
  unprocessable(
    "OUT_OF_MOVE_WINDOW",
    `Chỉ dời được tới tối đa ${MOVE_WINDOW_DAYS} ngày từ hôm nay`,
  );
// Cùng mã / câu với courtUnavailable của booking.service (file đó import prisma nên không import ở đây)
export const courtUnavailable = () =>
  unprocessable("COURT_UNAVAILABLE", "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác");
export const undoNotAvailable = () =>
  unprocessable("UNDO_NOT_AVAILABLE", "Không thể hoàn tác thao tác này nữa");

// --- Hàm thuần ------------------------------------------------------------------------------------

type MoveState = { status: BookingStatus; startAt: Date };

// BR-01: PENDING / CONFIRMED và bây giờ < startAt (so tới mili giây, như điều kiện huỷ hộ)
export const isMovable = (row: MoveState, now: Date): boolean =>
  MOVABLE_STATUSES.includes(row.status) && row.startAt.getTime() > now.getTime();

// startAt hợp lệ làm giờ bắt đầu mới: giây, mili giây = 0 và phút VN chia hết cho 30 (BR-04)
export const isOnMoveStep = (d: Date): boolean =>
  d.getTime() % MINUTE_MS === 0 && toVietnamParts(d).minuteOfDay % MOVE_STEP_MINUTES === 0;

// Cùng sân, cùng giờ bắt đầu (tới mili giây): đích trùng đúng chỗ hiện tại (TL-2)
export const sameSpot = (
  a: { courtId: number; startAt: Date },
  b: { courtId: number; startAt: Date },
): boolean => a.courtId === b.courtId && a.startAt.getTime() === b.startAt.getTime();

// Ngày VN của startAt nằm trong [hôm nay VN, hôm nay VN + 84]
export const isWithinMoveWindow = (startAt: Date, now: Date): boolean => {
  const today = vietnamDateString(now);
  const day = vietnamDateString(startAt);
  return day >= today && day <= addDaysToDateString(today, MOVE_WINDOW_DAYS);
};

export type MoveCourtInfo = { venueId: number; sportId: number };
export type MoveTargetInfo = MoveCourtInfo & {
  courtActive: boolean;
  venueActive: boolean;
  sportActive: boolean;
  openTime: string;
  closeTime: string;
};

// Kiểm đích theo ĐÚNG thứ tự BR-08 (mỗi bước dừng ở lỗi đầu tiên):
//   COURT_NOT_IN_VENUE → SPORT_MISMATCH → COURT_UNAVAILABLE → PAST_TIME → OUT_OF_MOVE_WINDOW
//   → OUTSIDE_OPENING_HOURS
export const assertMoveTarget = ({
  oldCourt,
  target,
  startAt,
  endAt,
  now,
}: {
  oldCourt: MoveCourtInfo;
  target: MoveTargetInfo;
  startAt: Date;
  endAt: Date;
  now: Date;
}): void => {
  if (target.venueId !== oldCourt.venueId) throw courtNotInVenue();
  if (target.sportId !== oldCourt.sportId) throw sportMismatch();
  if (!target.courtActive || !target.venueActive || !target.sportActive) throw courtUnavailable();
  if (startAt.getTime() <= now.getTime()) throw pastTime();
  if (!isWithinMoveWindow(startAt, now)) throw outOfMoveWindow();
  assertWithinOpeningHours(startAt, endAt, target.openTime, target.closeTime);
};

// --- Lưới lựa chọn dời (GET move-options) ----------------------------------------------------------

export type MoveSlotStatus = "FREE" | "BUSY" | "PAST" | "CURRENT";

// Phút trong ngày VN của mọi giờ bắt đầu có thể chọn: bước 30 phút, từ giờ mở cửa (làm tròn lên bước)
// sao cho đơn (dài `durationMinutes`) kết thúc không quá giờ đóng cửa
export const slotStartsFor = (
  openTime: string,
  closeTime: string,
  durationMinutes: number,
): number[] => {
  const close = hhmmToMinutes(closeTime);
  const starts: number[] = [];
  for (
    let s = Math.ceil(hhmmToMinutes(openTime) / MOVE_STEP_MINUTES) * MOVE_STEP_MINUTES;
    s + durationMinutes <= close;
    s += MOVE_STEP_MINUTES
  ) {
    starts.push(s);
  }
  return starts;
};

// Tình trạng một ô (sân, giờ bắt đầu) khi dời đơn `current`: CURRENT = đúng chỗ hiện tại; PAST = giờ
// bắt đầu không còn ở tương lai; BUSY = trùng đơn khác (`others` đã bỏ chính đơn đang dời); còn lại FREE.
// Chỉ để GỢI Ý; POST /move kiểm lại dưới khoá.
export const slotStatus = ({
  courtId,
  startAt,
  endAt,
  current,
  others,
  now,
}: {
  courtId: number;
  startAt: Date;
  endAt: Date;
  current: { courtId: number; startAt: Date };
  others: ReadonlyArray<{ startAt: Date; endAt: Date }>;
  now: Date;
}): MoveSlotStatus => {
  if (sameSpot({ courtId, startAt }, current)) return "CURRENT";
  if (startAt.getTime() <= now.getTime()) return "PAST";
  if (others.some((b) => overlaps(startAt, endAt, b.startAt, b.endAt))) return "BUSY";
  return "FREE";
};

import { type AppError, unprocessable } from "../../lib/errors";
import {
  addDaysToDateString,
  diffMinutes,
  hhmmToMinutes,
  toVietnamParts,
  vietnamDateString,
} from "../../utils/time";
import { formatRange, isWithinHours } from "../pricing/pricing.calc";
import { MAX_DAYS_AHEAD, MAX_DURATION_MINUTES, MIN_DURATION_MINUTES } from "./booking.schema";

// Hàm thuần của đặt sân (design booking 2.2): POST và báo giá dùng chung, test không cần MySQL.
// Mọi phép tính ngày / phút theo giờ VN bằng phép cộng UTC+7, không phụ thuộc TZ của máy chạy.

export const invalidDuration = () =>
  unprocessable("INVALID_DURATION", "Mỗi lần đặt từ 1 đến 4 giờ");
export const pastTime = () => unprocessable("PAST_TIME", "Không thể đặt khung giờ đã qua");
export const outOfBookingWindow = () =>
  unprocessable("OUT_OF_BOOKING_WINDOW", "Chỉ đặt được từ hôm nay đến 13 ngày tới");

// Bước 2–4 của BR-06 (ngoài transaction), ném lỗi đúng thứ tự:
//   thời lượng ngoài [60, 240]     → 422 INVALID_DURATION
//   startAt ≤ now                   → 422 PAST_TIME             [Q4: không thêm thời gian tối thiểu]
//   ngày VN của startAt ngoài [hôm nay VN, hôm nay VN + 13] → 422 OUT_OF_BOOKING_WINDOW   [Q5]
// `outOfWindow` tạo lỗi cửa sổ 14 ngày: đặt định kỳ truyền câu riêng cho NGÀY BẮT ĐẦU của chuỗi
// (cùng mã OUT_OF_BOOKING_WINDOW), không cần bắt lỗi rồi ném lại.
export const assertBookingWindow = (
  startAt: Date,
  endAt: Date,
  now: Date,
  outOfWindow: () => AppError = outOfBookingWindow,
): void => {
  const minutes = diffMinutes(startAt, endAt);
  if (minutes < MIN_DURATION_MINUTES || minutes > MAX_DURATION_MINUTES) throw invalidDuration();
  if (startAt.getTime() <= now.getTime()) throw pastTime();
  const today = vietnamDateString(now);
  const day = vietnamDateString(startAt);
  // Chuỗi yyyy-MM-dd so theo thứ tự từ điển đúng bằng thứ tự ngày
  if (day < today || day > addDaysToDateString(today, MAX_DAYS_AHEAD)) throw outOfWindow();
};

// Bước 7 (BR-04): khung [start, end) theo phút trong ngày VN của startAt nằm trọn [open, close].
// end = start + số phút của đơn, nên đơn qua nửa đêm có end > 1440 ≥ close → luôn bị từ chối;
// close "24:00" = 1440 (ADR-0004) cho phép đơn 23:00–24:00.
export const assertWithinOpeningHours = (
  startAt: Date,
  endAt: Date,
  openTime: string,
  closeTime: string,
): void => {
  const open = hhmmToMinutes(openTime);
  const close = hhmmToMinutes(closeTime);
  const start = toVietnamParts(startAt).minuteOfDay;
  const end = start + diffMinutes(startAt, endAt);
  if (!isWithinHours({ start, end }, open, close)) {
    throw unprocessable(
      "OUTSIDE_OPENING_HOURS",
      `Khung giờ này nằm ngoài giờ mở cửa của sân (${formatRange(open, close)})`,
    );
  }
};

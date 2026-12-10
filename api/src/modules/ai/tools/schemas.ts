import { z } from "zod";
import { hhmmToMinutes, isRealDateString } from "../../../utils/time";
import {
  MAX_DAYS_AHEAD,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from "../../bookings/booking.schema";
import { isBrowseDate } from "../../browse/browse.schema";

// Schema tham số tool (design ai-assistant 2.4). JSON schema gửi cho mô hình chỉ giữ kiểu cơ bản, enum,
// pattern đơn giản và description (strict tool use); phần ràng buộc chặt nằm ở refine / min / max và
// chỉ kiểm ở máy chủ (registry.sanitizeSchema bỏ các keyword còn lại). Thông báo lỗi bằng tiếng Việt
// để mô hình đọc được và nói lại cho khách.

export const MSG = {
  dateFormat: "Ngày phải có dạng yyyy-MM-dd (giờ Việt Nam), ví dụ 2026-12-11",
  dateWindow: `Chỉ tra được từ hôm nay đến ${MAX_DAYS_AHEAD} ngày tới (giờ Việt Nam)`,
  startTime:
    "Giờ bắt đầu phải dạng HH:mm theo mốc 30 phút (ví dụ 18:00, 18:30), từ 00:00 tới 23:30",
  endTime: "Giờ kết thúc phải dạng HH:mm theo mốc 30 phút (ví dụ 20:00), tối đa 24:00 (nửa đêm)",
  endAfterStart: "Giờ kết thúc phải sau giờ bắt đầu",
  duration: `Thời lượng từ ${MIN_DURATION_MINUTES} tới ${MAX_DURATION_MINUTES} phút (1–4 giờ), theo mốc 30 phút: 60, 90, …, 240`,
  courtId: "court_id phải là số nguyên dương lấy từ kết quả tool trước",
  bookingId: "booking_id phải là số nguyên dương lấy từ kết quả don_cua_toi",
  slug: "slug cụm sân không hợp lệ (lấy từ kết quả tim_san)",
  weeks: "so_tuan phải từ 2 đến 12",
} as const;

const MAX_ID = 2_147_483_647;

// Ngày thật dạng yyyy-MM-dd (không giới hạn khoảng): đặt / báo giá để service báo PAST_TIME,
// OUT_OF_BOOKING_WINDOW đúng mã
export const ngayAny = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: MSG.dateFormat, abort: true })
  .refine((v) => isRealDateString(v), { message: MSG.dateFormat, abort: true })
  .describe("Ngày theo giờ Việt Nam, dạng yyyy-MM-dd");

// Ngày tra cứu: từ hôm nay đến hôm nay + 13 ngày, tính theo ngày VN (không theo UTC)
export const ngaySearch = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: MSG.dateFormat, abort: true })
  .refine((v) => isRealDateString(v), { message: MSG.dateFormat, abort: true })
  .refine((v) => isBrowseDate(v, new Date()), MSG.dateWindow)
  .describe("Ngày theo giờ Việt Nam, dạng yyyy-MM-dd, từ hôm nay đến 13 ngày tới");

// 00:00 … 23:30 theo mốc 30 phút (24:00 chỉ hợp lệ làm giờ kết thúc)
const START_MARK = /^([01]\d|2[0-3]):(00|30)$/;

export const gioBatDau = z
  .string()
  .regex(/^\d{2}:\d{2}$/, { message: MSG.startTime, abort: true })
  .refine((v) => START_MARK.test(v), MSG.startTime)
  .describe("Giờ bắt đầu theo giờ Việt Nam, dạng HH:mm, mốc 30 phút");

export const gioKetThuc = z
  .string()
  .regex(/^\d{2}:\d{2}$/, { message: MSG.endTime, abort: true })
  .refine((v) => v === "24:00" || START_MARK.test(v), MSG.endTime)
  .describe("Giờ kết thúc theo giờ Việt Nam, dạng HH:mm, mốc 30 phút; 24:00 là nửa đêm");

// hhmmToMinutes ném lỗi với giờ sai dạng (25:00); refine chạy trước kiểm này nên bọc lại
const safeHhmm = (v: string): string => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "00:00");

export const thoiLuong = z
  .number()
  .int(MSG.duration)
  .refine(
    (v) => v >= MIN_DURATION_MINUTES && v <= MAX_DURATION_MINUTES && v % 30 === 0,
    MSG.duration,
  )
  .describe("Thời lượng bằng phút: 60, 90, 120, 150, 180, 210 hoặc 240");

export const courtId = z
  .number()
  .int(MSG.courtId)
  .min(1, MSG.courtId)
  .max(MAX_ID, MSG.courtId)
  .describe("Mã sân con, lấy từ kết quả tim_san");

export const endAfterStart = (v: { gio_bat_dau: string; gio_ket_thuc: string }): boolean =>
  hhmmToMinutes(safeEnd(v.gio_ket_thuc)) > hhmmToMinutes(safeHhmm(v.gio_bat_dau));

const safeEnd = (v: string): string => (v === "24:00" ? v : safeHhmm(v));

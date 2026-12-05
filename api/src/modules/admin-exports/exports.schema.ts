import { z } from "zod";
import {
  ADMIN_BOOKINGS_MESSAGES,
  MAX_RANGE_DAYS,
  bookingFilterShape,
  dateString,
  refineBookingFilters,
  sortSchema,
} from "../admin-bookings/adminBookings.schema";

// Tham số GET /api/admin/exports/bookings (design excel-export 2.3). Dùng lại bộ lọc của danh sách
// đơn (bookingFilterShape, refineBookingFilters): cùng validator, cùng câu lỗi. Khác danh sách đơn:
// from / to BẮT BUỘC (xuất luôn cần khoảng rõ ràng), tham số lạ (id, recurringId, customerId, page…)
// bị từ chối thay vì bỏ qua.

export const MAX_EXPORT_DAYS = MAX_RANGE_DAYS; // 92 ngày, tính cả hai đầu [Q2]
export const MAX_EXPORT_ROWS = 50_000; // đơn / file [Q2]
export const EXPORT_BATCH = 1_000; // đơn mỗi lô đọc từ DB
export const EXPORT_TIMEOUT_MS = 60_000; // thời gian tối đa một lần xuất (BR-08)

// 50000 → "50.000" (không phụ thuộc ICU của máy chạy)
const dotted = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export const EXPORT_MESSAGES = {
  rangeTooLong: `Chỉ xuất tối đa ${MAX_EXPORT_DAYS} ngày một lần`,
  unsupported: "Tham số không hỗ trợ khi xuất Excel",
  dateRequired: "Chọn khoảng ngày cần xuất",
  tooLarge: `Quá nhiều đơn để xuất (tối đa ${dotted(MAX_EXPORT_ROWS)}), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm`,
  tooManyRequests: "Bạn xuất file quá nhiều lần, vui lòng thử lại sau 15 phút",
  inProgress: "Đang tạo một file khác, vui lòng chờ xong",
} as const;

// Thiếu / rỗng → "Chọn khoảng ngày cần xuất"; có giá trị thì kiểm như mọi ô ngày khác
const requiredDate = z
  .string({ error: EXPORT_MESSAGES.dateRequired })
  .min(1, { error: EXPORT_MESSAGES.dateRequired })
  .pipe(dateString);

export const exportQuerySchema = z
  .strictObject(
    { from: requiredDate, to: requiredDate, ...bookingFilterShape, sort: sortSchema },
    { error: EXPORT_MESSAGES.unsupported },
  )
  .superRefine(refineBookingFilters(EXPORT_MESSAGES.rangeTooLong));

export type ExportQuery = z.infer<typeof exportQuerySchema>;

// Câu lỗi dùng lại của danh sách đơn (web dùng cùng chữ ở hộp xuất – parity test)
export const EXPORT_DATE_MESSAGES = {
  dateInvalid: ADMIN_BOOKINGS_MESSAGES.dateInvalid,
  toBeforeFrom: ADMIN_BOOKINGS_MESSAGES.toBeforeFrom,
} as const;

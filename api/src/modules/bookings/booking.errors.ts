import { notFound } from "../../lib/errors";

// Lỗi đơn dùng chung cho nhiều luồng (huỷ đơn, check-in, lịch nhân viên). Lỗi riêng của từng luồng
// vẫn nằm trong *.rules.ts của luồng đó.

export const BOOKING_NOT_FOUND_MESSAGE = "Không tìm thấy đơn";

// 404 NOT_FOUND: đơn không có, không thuộc khách, hoặc ngoài cụm được gán – cùng một body
export const bookingNotFound = () => notFound(BOOKING_NOT_FOUND_MESSAGE);

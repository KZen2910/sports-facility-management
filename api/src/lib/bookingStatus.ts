import { BookingStatus } from "../generated/prisma/enums";

// Đơn còn giữ chỗ (đơn CANCELLED không tính). Một định nghĩa "đã có người đặt" dùng chung cho lọc
// giờ trống ở danh sách cụm, lưới giờ (venue-browse 2.4, 2.6) và kiểm trùng / đếm giới hạn 10 đơn
// khi đặt sân (booking 2.3).
export const HOLDING_STATUSES = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
];

// Đơn được tính doanh thu trên trang tổng quan admin (admin-dashboard BR-02, Q1): đã xác nhận hoặc
// đã nhận sân. PENDING (bản 2: giữ chỗ chờ thanh toán) và CANCELLED không tính.
export const REVENUE_STATUSES = [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];

// Nhãn tiếng Việt của trạng thái đơn trong file xuất Excel (excel-export BR-04). PHẢI giống nhãn của
// web (features/my-bookings/status.ts) – test parity ở web so từng chữ.
export const BOOKING_STATUS_LABEL: Readonly<Record<BookingStatus, string>> = {
  [BookingStatus.PENDING]: "Chờ xác nhận",
  [BookingStatus.CONFIRMED]: "Đã xác nhận",
  [BookingStatus.CHECKED_IN]: "Đã nhận sân",
  [BookingStatus.CANCELLED]: "Đã huỷ",
};

import { AppError, conflict, unprocessable } from "../../lib/errors";

// Mã lỗi của people (design 2.4–2.11). Web dịch theo error.code (web/src/features/people/errors.ts).

export const PEOPLE_DEMO_MESSAGE = "Tài khoản demo không được thực hiện thao tác này";

// Khách, Quản lý (kể cả chính mình), id không tồn tại → CÙNG một body (BR-07, AC-03.4)
export const staffNotFound = () => new AppError(404, "STAFF_NOT_FOUND", "Không tìm thấy nhân viên");
export const customerNotFound = () =>
  new AppError(404, "CUSTOMER_NOT_FOUND", "Không tìm thấy khách hàng");

// Ngừng tài khoản đã ngừng / mở tài khoản đang hoạt động (hai Quản lý bấm cùng lúc – AC-07.5)
export const accountStatusChanged = () =>
  conflict("ACCOUNT_STATUS_CHANGED", "Trạng thái tài khoản đã thay đổi, vui lòng tải lại");

// Thêm cụm đang ngừng hoạt động (TL-11); cụm ngừng ĐÃ gán vẫn giữ / gỡ được (Q5)
export const venueInactive = () =>
  unprocessable("VENUE_INACTIVE", "Cụm sân đã ngừng hoạt động, không gán thêm được");

export const emailTaken = () => conflict("EMAIL_TAKEN", "Email này đã được sử dụng");

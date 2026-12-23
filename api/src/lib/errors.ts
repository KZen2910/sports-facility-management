// Lỗi nghiệp vụ có mã HTTP và mã lỗi rõ ràng.
// Service ném AppError; errorHandler chuyển thành JSON { error: { code, message } }.
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, "BAD_REQUEST", message, details);

export const unauthorized = (message = "Bạn cần đăng nhập") =>
  new AppError(401, "UNAUTHORIZED", message);

export const forbidden = (message = "Bạn không có quyền thực hiện thao tác này") =>
  new AppError(403, "FORBIDDEN", message);

export const notFound = (message = "Không tìm thấy dữ liệu") =>
  new AppError(404, "NOT_FOUND", message);

export const conflict = (code: string, message: string) => new AppError(409, code, message);

export const unprocessable = (code: string, message: string) => new AppError(422, code, message);

// Token hết hạn / sai chữ ký / payload sai, hoặc tài khoản đã bị xoá (BR-18).
export const sessionExpired = () =>
  new AppError(401, "SESSION_EXPIRED", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại");

// Hệ thống đang bận (design pricing 2.10, 2.12): hết lượt thử lại deadlock, chờ khoá dòng quá lâu
// (MySQL 1205) hoặc transaction quá thời gian (Prisma P2028). Client thử lại sau.
// HEAD / phương thức không hỗ trợ ở route chỉ cho GET (luồng SSE công khai của lưới giờ)
export const methodNotAllowed = () =>
  new AppError(405, "METHOD_NOT_ALLOWED", "Phương thức không được hỗ trợ");

export const serverBusy = () =>
  new AppError(503, "SERVER_BUSY", "Hệ thống đang bận, vui lòng thử lại");

// Tài khoản demo (isDemoAccount trong lib/demoViewer.ts): my-account M1 (đổi hồ sơ / mật khẩu),
// people Q9 (mọi thao tác ghi), admin-bookings TB-1 (Quản lý demo huỷ hộ đơn không phải của tài khoản
// seed), people H-1 (nhân viên demo check-in đơn khách thật). Cùng mã, câu theo ngữ cảnh.
export const demoAccountReadonly = (message = "Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ") =>
  new AppError(403, "DEMO_ACCOUNT_READONLY", message);

// Thông báo trong web (notification-center): không tồn tại HOẶC của người khác (cùng response, BR-06)
export const notificationNotFound = () =>
  new AppError(404, "NOTIFICATION_NOT_FOUND", "Không tìm thấy thông báo");

// Lỗi 404 dùng chung giữa các module (venues, courts, pricing, browse).
export const venueNotFound = () => new AppError(404, "VENUE_NOT_FOUND", "Không tìm thấy cụm sân");
export const sportNotFound = () => new AppError(404, "SPORT_NOT_FOUND", "Không tìm thấy môn");
export const courtNotFound = () => new AppError(404, "COURT_NOT_FOUND", "Không tìm thấy sân con");

// Chủ đề theo mùa (seasonal-themes): mã chủ đề không có trong danh mục; version lệch (khoá lạc quan, Q7)
export const seasonalThemeNotFound = () =>
  new AppError(404, "SEASONAL_THEME_NOT_FOUND", "Chủ đề không còn được hỗ trợ, vui lòng tải lại");
export const seasonalThemeChanged = () =>
  new AppError(
    409,
    "SEASONAL_THEME_CHANGED",
    "Cấu hình vừa được người khác thay đổi, vui lòng tải lại",
  );

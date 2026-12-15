import type { RequestHandler } from "express";
import { type InFlightLock, createInFlightLock, takeInFlightLock } from "../../lib/inFlightLock";

// Trần số request thống kê A1–A5 chạy ĐỒNG THỜI (design admin-analytics 2.1, review bảo mật). Pool
// Prisma chỉ có 10 kết nối; mỗi request đọc chạy tuần tự nên giữ 1 kết nối. Không có trần thì một Quản
// lý demo (mật khẩu công khai) gửi hàng trăm request kỳ 366 ngày là chiếm hết pool, làm nghẽn đặt sân.
// Khoá RIÊNG, tách khỏi `exportLock` của xuất Excel (A6 vẫn có trần 2 file riêng).
//
// Số liệu (ngân sách pool 10 kết nối):
//   - global = 6: tối đa 6 kết nối cho A1–A5, cộng tối đa 2 file Excel (ADR-0019) = 8; luôn còn ≥ 2
//     kết nối cho đặt sân và các API khác.
//   - perUser = 6: một lần mở trang gọi 5 API song song; đổi bộ lọc nhanh thì request cũ còn chạy ở
//     server, nên cần dư 1 so với 5. Bằng `global` nên một tài khoản gửi dồn dập nhận 429 (do chính
//     mình), còn tài khoản khác nhận 503 khi cả hệ thống đã đầy.
//
// Mã lỗi (web thử lại theo mã):
//   - 429 TOO_MANY_REQUESTS: tài khoản này đã có đủ 6 request thống kê đang chạy.
//   - 503 SERVER_BUSY: toàn hệ thống đã đủ 6 request thống kê đang chạy (do bất kỳ tài khoản nào).

export const MAX_ANALYTICS_PER_USER = 6;
export const MAX_ANALYTICS_GLOBAL = 6;
export const ANALYTICS_BUSY_MESSAGE =
  "Bạn đang tải quá nhiều số liệu cùng lúc, vui lòng thử lại sau giây lát";

export type AnalyticsLock = InFlightLock;

export const createAnalyticsLock = (
  perUser: number = MAX_ANALYTICS_PER_USER,
  global: number = MAX_ANALYTICS_GLOBAL,
): AnalyticsLock =>
  createInFlightLock({
    perUser,
    global,
    status: 429,
    code: "TOO_MANY_REQUESTS",
    message: ANALYTICS_BUSY_MESSAGE,
  });

export const analyticsLock = createAnalyticsLock();

// Bọc controller: nhận quyền sở hữu khoá NGAY (cùng tick với middleware khoá) rồi nhả trong `finally`
// SAU KHI truy vấn xong (kết nối đã trả về pool). KHÔNG nhả khi socket đóng: nếu nhả lúc client ngắt,
// client ngắt sớm rồi gửi tiếp sẽ lách được trần trong khi truy vấn cũ vẫn đang giữ kết nối.
export const holdUntilDone =
  (handler: RequestHandler): RequestHandler =>
  async (req, res, next) => {
    const release = takeInFlightLock(res);
    try {
      await handler(req, res, next);
    } finally {
      release();
    }
  };

import { env } from "./env";

// Nới hạn mức rate limit CHO TEST E2E (biến E2E_RELAX_RATE_LIMIT, chỉ bật được khi database *_e2e,
// xem envSchema). Mọi test E2E đi từ một IP (127.0.0.1) và dùng chung vài tài khoản demo, nên khi bộ
// E2E lớn dần thì vượt mức chung 300 request / 15 phút / IP. Nhân hạn mức với hệ số dưới đây thay vì
// tắt hẳn: vẫn còn trần để test 429 / hành vi giới hạn không biến mất.
// Chỉ áp cho limiter theo IP / tài khoản của luồng web thường (chung, nội bộ, nhân viên, chat, lưới
// giờ trống, đặt sân, khách huỷ / hoàn tác huỷ, xem trước định kỳ, xuất Excel, nhập Excel – limiter chống tốn tài nguyên, không
// phải chốt bảo mật; vẫn còn trần 500 / 1000 lần / 15 phút, excel-export TL-6, excel-import TL-7). KHÔNG áp cho đăng nhập / đăng ký / theo email / đổi mật
// khẩu / huỷ hộ / ghi people & tasks: các limiter đó là chốt bảo mật và có test E2E / tích hợp kiểm khoá.
export const E2E_RATE_LIMIT_FACTOR = 50;

export const relaxedLimit = (limit: number, relaxed: boolean = env.E2E_RELAX_RATE_LIMIT): number =>
  relaxed ? limit * E2E_RATE_LIMIT_FACTOR : limit;

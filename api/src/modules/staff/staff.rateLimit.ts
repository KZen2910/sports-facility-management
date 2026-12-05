import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { ACCESS_TOKEN_COOKIE } from "../../lib/authCookie";
import { claimsFromToken } from "../../middlewares/auth";
import { clientKey, createRateLimiter } from "../../middlewares/rateLimit";

// Rate limit của /api/staff theo TÀI KHOẢN (review bảo mật T1, design staff-schedule 2.8).
// Vấn đề: nhân viên một cụm dùng chung Wi-Fi (một IP) và trang /staff tự làm mới mỗi 60 giây →
// cùng đếm vào mức chung 300 / 15 phút / IP, vài máy là hết lượt của cả cụm.
// Cách làm:
// - staffLimiter: 300 / 15 phút / tài khoản cho MỌI route /api/staff (cả check-in).
// - staffCheckInLimiter: thêm 60 / phút / tài khoản riêng cho POST check-in.
// - withStaffIpLimit(globalLimiter, staffIpLimiter): request /api/staff có JWT hợp lệ (chữ ký +
//   `sub`) không đếm vào mức chung 300 / 15 phút / IP mà vào trần IP RIÊNG cao hơn: 1500 / 15 phút /
//   IP. Vẫn phải có trần theo IP (review bổ sung): tài khoản khách đăng ký miễn phí, một IP tạo nhiều
//   tài khoản thì mỗi tài khoản có 300 lượt riêng – trần IP chặn tổng. Không cookie / token sai /
//   route khác → mức chung như cũ.
//   Phép tính 1500: một máy mở /staff ≈ 15 lượt tự làm mới (60 giây) + ~45 lượt thao tác (mở trang,
//   đổi cụm, refetch khi quay lại tab, check-in) ≈ 60 lượt / 15 phút → 1500 / 60 = 25 máy, đủ
//   ~20 máy chung Wi-Fi một cụm kèm dư.
// Khoá đếm lấy từ `sub` của JWT đã kiểm chữ ký (claimsFromToken – không đọc DB), chính là
// req.user.id sau requireAuth. staffLimiter đặt TRƯỚC requireAuth: token hợp lệ nhưng phiên đã
// thu hồi (đổi mật khẩu, tài khoản bị xoá) vẫn bị đếm theo tài khoản, không chỉ dựa vào trần IP
// riêng. Lưu trong bộ nhớ (khởi động lại API là reset), như các limiter khác ở bản 1.
// NODE_ENV=test → 1000; test 429 dựng router với limiter nhỏ (createStaffRouter({ ... })).

const TEST_LIMIT = 1000;
export const STAFF_USER_LIMIT = 300;
export const STAFF_CHECKIN_USER_LIMIT = 60;

export const STAFF_IP_LIMIT_VALUE = 1500;

export const STAFF_IP_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? 100_000 : relaxedLimit(STAFF_IP_LIMIT_VALUE),
  message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
} as const;

export const STAFF_LIMIT = {
  windowMs: 15 * 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(STAFF_USER_LIMIT),
  message: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
} as const;

export const STAFF_CHECKIN_LIMIT = {
  windowMs: 60_000,
  limit: env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(STAFF_CHECKIN_USER_LIMIT),
  message: "Bạn check-in quá nhanh, vui lòng thử lại sau ít phút",
} as const;

// Id tài khoản trong JWT của cookie phiên (đã kiểm chữ ký HS256, hạn, `sub`); không có → null.
// Không đọc DB: phiên có còn hiệu lực hay không do requireAuth quyết định.
export const sessionUserId = (req: Request): number | null => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") return null;
  return claimsFromToken(token)?.id ?? null;
};

// Tiền tố riêng để không chung bộ đếm với bookingLimiter ("user:<id>") nếu sau này dùng chung store.
export const staffRateKey = (req: Request): string => {
  const id = req.user?.id ?? sessionUserId(req);
  return id === null ? clientKey(req) : `staff:user:${id}`;
};

export const staffCheckInRateKey = (req: Request): string => {
  const id = req.user?.id ?? sessionUserId(req);
  return id === null ? clientKey(req) : `staff-checkin:user:${id}`;
};

export const createStaffLimiter = (limit: number = STAFF_LIMIT.limit) =>
  createRateLimiter({ ...STAFF_LIMIT, limit, keyGenerator: staffRateKey });

export const createStaffCheckInLimiter = (limit: number = STAFF_CHECKIN_LIMIT.limit) =>
  createRateLimiter({ ...STAFF_CHECKIN_LIMIT, limit, keyGenerator: staffCheckInRateKey });

// Trần theo IP (clientKey, như mức chung) cho request /api/staff có phiên. Bộ đếm riêng (instance
// riêng), không chung với globalLimiter.
export const createStaffIpLimiter = (limit: number = STAFF_IP_LIMIT.limit) =>
  createRateLimiter({ ...STAFF_IP_LIMIT, limit });

export const staffIpLimiter = createStaffIpLimiter();
export const staffLimiter = createStaffLimiter();
export const staffCheckInLimiter = createStaffCheckInLimiter();

// Đường dẫn tương đối với mount "/api". Không phân biệt hoa thường như router Express (mặc định
// caseSensitive: false), để "/api/STAFF/…" (vẫn vào staffRouter) cũng được nhận ra.
const STAFF_PATH = /^\/staff(?:\/|$)/i;

export const isStaffSessionRequest = (req: Request): boolean =>
  STAFF_PATH.test(req.path) && sessionUserId(req) !== null;

// Limiter theo IP gắn ở "/api" (sau cookieParser): request /api/staff có phiên hợp lệ → trần IP
// riêng (cao); còn lại → mức chung.
export const withStaffIpLimit =
  (globalLimiter: RequestHandler, staffIp: RequestHandler = staffIpLimiter): RequestHandler =>
  (req, res, next) =>
    isStaffSessionRequest(req) ? staffIp(req, res, next) : globalLimiter(req, res, next);

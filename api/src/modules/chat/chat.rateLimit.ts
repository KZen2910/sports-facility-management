import type { Request, RequestHandler } from "express";
import { env } from "../../config/env";
import { relaxedLimit } from "../../config/rateLimitRelax";
import { Role } from "../../generated/prisma/enums";
import { accountKey, isSharedAccountCached } from "./chat.shared";
import { createRateLimiter, clientKey } from "../../middlewares/rateLimit";
import { isStaffSessionRequest, sessionUserId, staffIpLimiter } from "../staff/staff.rateLimit";
import {
  CHAT_CUSTOMER_PER_15_MIN,
  CHAT_CUSTOMER_SEND_PER_MIN,
  CHAT_IP_PER_15_MIN,
  CHAT_SEND_WINDOW_MS,
  CHAT_STAFF_SEND_PER_MIN,
  CHAT_STREAM_PER_MIN,
  CHAT_TYPING_PER_MIN,
  CHAT_USER_PER_15_MIN,
} from "./chat.config";

// Rate limit của chat (design live-chat 2.2). Mọi bộ đếm theo TÀI KHOẢN (khoá từ JWT đã kiểm chữ ký,
// như staff.rateLimit.ts), cửa sổ cố định, lưu trong bộ nhớ (chỉ 1 instance API). NODE_ENV=test nới
// hạn mức; test 429 dựng router với limiter nhỏ.
const TEST_LIMIT = 100_000;
const limitOf = (value: number) => (env.NODE_ENV === "test" ? TEST_LIMIT : relaxedLimit(value));

// Tài khoản demo dùng chung: khoá thêm IP để một người không dùng hết hạn mức của mọi người (TB-1)
const keyOf = (prefix: string) => (req: Request) => {
  const id = req.user?.id ?? sessionUserId(req);
  return id === null
    ? clientKey(req)
    : `chat:${prefix}:${accountKey(id, isSharedAccountCached(id), req)}`;
};

const MESSAGE = "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút";
const SEND_MESSAGE = "Bạn gửi nhanh quá, vui lòng đợi một chút";

export const createChatLimiter = (limit = limitOf(CHAT_USER_PER_15_MIN)) =>
  createRateLimiter({ windowMs: 15 * 60_000, limit, message: MESSAGE, keyGenerator: keyOf("all") });

// Khách hàng: 300 / 15 phút / tài khoản (T-5); nhân viên / Quản lý giữ chatLimiter 900. Đặt SAU
// requireAuth (cần vai trò), bổ sung cho chatLimiter chạy trước requireAuth.
export const createChatCustomerLimiter = (
  limit = limitOf(CHAT_CUSTOMER_PER_15_MIN),
): RequestHandler => {
  const limiter = createRateLimiter({
    windowMs: 15 * 60_000,
    limit,
    message: MESSAGE,
    keyGenerator: keyOf("customer"),
  });
  return (req, res, next) => (req.user?.role === Role.CUSTOMER ? limiter(req, res, next) : next());
};

// Gửi tin: khách 10 / phút, nhân viên / Quản lý 30 / phút; tin đầu tạo cuộc chung bộ đếm
export const createChatSendLimiter = (
  customerLimit = limitOf(CHAT_CUSTOMER_SEND_PER_MIN),
  staffLimit = limitOf(CHAT_STAFF_SEND_PER_MIN),
): RequestHandler => {
  const make = (limit: number) =>
    createRateLimiter({
      windowMs: CHAT_SEND_WINDOW_MS,
      limit,
      message: SEND_MESSAGE,
      keyGenerator: keyOf("send"),
    });
  const customer = make(customerLimit);
  const staff = make(staffLimit);
  return (req, res, next) => (req.user?.role === Role.CUSTOMER ? customer : staff)(req, res, next);
};

export const createChatTypingLimiter = (limit = limitOf(CHAT_TYPING_PER_MIN)) =>
  createRateLimiter({
    windowMs: CHAT_SEND_WINDOW_MS,
    limit,
    message: MESSAGE,
    keyGenerator: keyOf("typing"),
  });

export const createChatStreamLimiter = (limit = limitOf(CHAT_STREAM_PER_MIN)) =>
  createRateLimiter({
    windowMs: CHAT_SEND_WINDOW_MS,
    limit,
    message: MESSAGE,
    keyGenerator: keyOf("stream"),
  });

export const createChatIpLimiter = (limit = limitOf(CHAT_IP_PER_15_MIN)) =>
  createRateLimiter({
    windowMs: 15 * 60_000,
    limit,
    message: "Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút",
  });

export const chatLimiter = createChatLimiter();
export const chatCustomerLimiter = createChatCustomerLimiter();
export const chatSendLimiter = createChatSendLimiter();
export const chatTypingLimiter = createChatTypingLimiter();
export const chatStreamLimiter = createChatStreamLimiter();
export const chatIpLimiter = createChatIpLimiter();

// Đường dẫn tương đối với mount "/api". Thông báo trong web (`/notifications`) cũng hỏi định kỳ từng
// tab nên dùng chung trần IP này, không trừ vào mức chung 300 (notification-center S1).
const CHAT_PATH = /^\/(?:chat|staff\/inbox|notifications)(?:\/|$)/i;

export const isChatSessionRequest = (req: Request): boolean =>
  CHAT_PATH.test(req.path) && sessionUserId(req) !== null;

// Trần IP ở "/api" (sau cookieParser): request chat / Hộp thư có phiên hợp lệ → trần 3000 / 15 phút
// (typing và nối lại luồng làm số request tăng nhiều; nhân viên một cụm chung Wi-Fi); các request
// /api/staff khác có phiên → trần nhân viên 1500; còn lại → mức chung 300.
export const withSessionIpLimit =
  (
    globalLimiter: RequestHandler,
    staffIp: RequestHandler = staffIpLimiter,
    chatIp: RequestHandler = chatIpLimiter,
  ): RequestHandler =>
  (req, res, next) => {
    if (isChatSessionRequest(req)) return chatIp(req, res, next);
    if (isStaffSessionRequest(req)) return staffIp(req, res, next);
    return globalLimiter(req, res, next);
  };

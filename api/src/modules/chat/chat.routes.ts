import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { notFound } from "../../lib/errors";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./chat.controller";
import {
  chatCustomerLimiter as defaultCustomerLimiter,
  chatLimiter as defaultLimiter,
  chatSendLimiter as defaultSendLimiter,
  chatStreamLimiter as defaultStreamLimiter,
  chatTypingLimiter as defaultTypingLimiter,
} from "./chat.rateLimit";
import {
  chatIdParamSchema,
  createConversationSchema,
  customerHistoryQuerySchema,
  emptyBodySchema,
  inboxQuerySchema,
  messagesQuerySchema,
  readSchema,
  sendMessageSchema,
  startQuerySchema,
  streamQuerySchema,
} from "./chat.schema";
import { markSharedAccount } from "./chat.shared";
import { stream } from "./chat.stream";

// /api/chat (khách) và /api/staff/inbox (nhân viên, Quản lý) – design live-chat 2.2. noStore ĐẦU
// TIÊN: mọi response (kể cả 401 / 403 / 400 / 404 / 429) không được cache. Vai trò kiểm TRƯỚC
// validate (không lộ schema); phạm vi cuộc kiểm ở service, đọc DB mỗi request. Limiter theo tài
// khoản (chat.rateLimit.ts): chatLimiter TRƯỚC requireAuth (khoá từ JWT) để phiên đã thu hồi vẫn bị
// đếm; send / typing / stream sau kiểm vai trò, TRƯỚC validate. Nhận limiter làm tham số để test
// dựng router với hạn mức nhỏ.
export type ChatLimiters = {
  limiter?: RequestHandler;
  customerLimiter?: RequestHandler;
  sendLimiter?: RequestHandler;
  typingLimiter?: RequestHandler;
  streamLimiter?: RequestHandler;
};

// Cuối mỗi router: đường dẫn không khớp → 404 ngay, không rơi xuống staffRouter (/api/staff) làm
// requireAuth chạy lần hai (cùng cách với /api/staff/tasks)
const unmatched: RequestHandler = (req, _res, next) => {
  next(notFound(`Không có route ${req.method} ${req.originalUrl.split("?")[0] ?? ""}`));
};

export const createChatRouters = ({
  limiter = defaultLimiter,
  customerLimiter = defaultCustomerLimiter,
  sendLimiter = defaultSendLimiter,
  typingLimiter = defaultTypingLimiter,
  streamLimiter = defaultStreamLimiter,
}: ChatLimiters = {}) => {
  const idParam = validate(chatIdParamSchema, "params");
  const customerOnly = requireRole(Role.CUSTOMER);
  const staffOnly = requireRole(Role.STAFF, Role.ADMIN);

  // ----- /api/chat -----
  const chatRouter = Router();
  chatRouter.use(noStore, limiter, requireAuth, markSharedAccount, customerLimiter);

  chatRouter.get("/start", customerOnly, validate(startQuerySchema, "query"), controller.start);
  chatRouter.get("/unread", customerOnly, controller.unread);
  chatRouter.get(
    "/stream",
    requireRole(Role.CUSTOMER, Role.STAFF, Role.ADMIN),
    streamLimiter,
    validate(streamQuerySchema, "query"),
    stream,
  );
  chatRouter.post(
    "/conversations",
    customerOnly,
    sendLimiter,
    validate(createConversationSchema),
    controller.create,
  );
  chatRouter.get(
    "/conversations",
    customerOnly,
    validate(customerHistoryQuerySchema, "query"),
    controller.history,
  );
  chatRouter.get("/conversations/:id", customerOnly, idParam, controller.detail);
  chatRouter.get(
    "/conversations/:id/messages",
    customerOnly,
    idParam,
    validate(messagesQuerySchema, "query"),
    controller.messages,
  );
  chatRouter.post(
    "/conversations/:id/messages",
    customerOnly,
    sendLimiter,
    idParam,
    validate(sendMessageSchema),
    controller.send,
  );
  chatRouter.post(
    "/conversations/:id/read",
    customerOnly,
    idParam,
    validate(readSchema),
    controller.read,
  );
  chatRouter.post(
    "/conversations/:id/typing",
    customerOnly,
    typingLimiter,
    idParam,
    validate(emptyBodySchema),
    controller.typing,
  );
  chatRouter.post(
    "/conversations/:id/close",
    customerOnly,
    idParam,
    validate(emptyBodySchema),
    controller.close,
  );

  // ----- /api/staff/inbox -----
  const inboxRouter = Router();
  inboxRouter.use(noStore, limiter, requireAuth, markSharedAccount, staffOnly);

  inboxRouter.get("/conversations", validate(inboxQuerySchema, "query"), controller.inboxList);
  inboxRouter.get("/unread", controller.inboxUnread);
  inboxRouter.get("/conversations/:id", idParam, controller.detail);
  inboxRouter.get(
    "/conversations/:id/messages",
    idParam,
    validate(messagesQuerySchema, "query"),
    controller.messages,
  );
  inboxRouter.post(
    "/conversations/:id/messages",
    sendLimiter,
    idParam,
    validate(sendMessageSchema),
    controller.send,
  );
  inboxRouter.post("/conversations/:id/read", idParam, validate(readSchema), controller.read);
  inboxRouter.post(
    "/conversations/:id/typing",
    typingLimiter,
    idParam,
    validate(emptyBodySchema),
    controller.typing,
  );
  inboxRouter.post(
    "/conversations/:id/close",
    idParam,
    validate(emptyBodySchema),
    controller.close,
  );

  chatRouter.use(unmatched);
  inboxRouter.use(unmatched);
  return { chatRouter, inboxRouter };
};

export const { chatRouter, inboxRouter } = createChatRouters();

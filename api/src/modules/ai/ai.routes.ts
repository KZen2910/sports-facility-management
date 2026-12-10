import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { optionalAuth, requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { bookingLimiter } from "../bookings/booking.rateLimit";
import { markSharedAccount } from "../chat/chat.shared";
import { customerCancelLimiter } from "../me/me.rateLimit";
import { aiRoleGate, createAiController } from "./ai.controller";
import type { ProposalStore } from "./ai.proposals";
import { aiMinuteLimiter } from "./ai.rateLimit";
import { defaultAiRuntime } from "./ai.runtime";
import { askSchema, emptyBody, proposalIdParam } from "./ai.schema";
import type { AiService } from "./ai.service";
import type { Request } from "express";

// Nhận service, kho đề xuất và các limiter làm tham số để test dựng router với mô hình giả và limiter
// nhỏ (design ai-assistant 3.1). Limiter đặt / huỷ phải là CHÍNH instance của trang đặt sân / Đơn của
// tôi để bộ đếm dùng chung (BR-04).
export type AiRouterDeps = {
  service: AiService;
  proposals: ProposalStore;
  minuteLimiter: RequestHandler;
  bookingLimiter: RequestHandler;
  cancelLimiter: RequestHandler;
  guestKey?: (req: Request) => string;
};

export const createAiRouter = (overrides: Partial<AiRouterDeps> = {}) => {
  const runtime = defaultAiRuntime();
  const deps: AiRouterDeps = {
    service: runtime.service,
    proposals: runtime.proposals,
    minuteLimiter: aiMinuteLimiter,
    bookingLimiter,
    cancelLimiter: customerCancelLimiter,
    ...overrides,
  };
  const c = createAiController({
    service: deps.service,
    proposals: deps.proposals,
    ...(deps.guestKey ? { guestKey: deps.guestKey } : {}),
  });
  const router = Router();
  // Mọi response (kể cả lỗi) không được cache
  router.use(noStore);

  // GET /api/ai/status – công khai, đọc phiên nếu có
  router.get("/status", optionalAuth, markSharedAccount, c.status);

  // POST /api/ai/ask – vãng lai hoặc CUSTOMER. Bộ đếm phút TRƯỚC validate: request sai dữ liệu cũng bị đếm.
  router.post(
    "/ask",
    optionalAuth,
    markSharedAccount,
    aiRoleGate,
    deps.minuteLimiter,
    validate(askSchema),
    c.ask,
  );

  router.post(
    "/proposals/:id/confirm",
    requireAuth,
    requireRole(Role.CUSTOMER),
    validate(proposalIdParam, "params"),
    c.loadProposal,
    c.limitByKind(deps.bookingLimiter, deps.cancelLimiter),
    validate(emptyBody),
    c.confirm,
  );

  router.post(
    "/proposals/:id/dismiss",
    requireAuth,
    requireRole(Role.CUSTOMER),
    validate(proposalIdParam, "params"),
    validate(emptyBody),
    c.dismiss,
  );

  return router;
};

export const aiRouter = createAiRouter();

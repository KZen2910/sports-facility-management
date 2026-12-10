import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { createDemoReadonlyGuard } from "../../lib/demoGuard";
import { notFound } from "../../lib/errors";
import { noStore } from "../../lib/http";
import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { MCP_MESSAGES } from "./mcp.config";
import * as controller from "./mcpTokens.controller";
import { mcpManageLimiter as defaultLimiter } from "./mcpTokens.rateLimit";
import { createMcpTokenSchema, mcpTokenIdParamSchema } from "./mcpTokens.schema";

// /api/me/mcp-tokens (design mcp-server 3.1–3.5). Gắn TRƯỚC /api/me (app.ts): nếu gắn sau thì requireAuth
// của meRouter chạy hai lần. noStore ĐẦU TIÊN: kể cả 201 có token đầy đủ không được cache.
//   GET    requireAuth → controller
//   POST   requireAuth → limiter 10 / giờ → chặn demo → validate → controller
//   DELETE requireAuth → limiter (chung bộ đếm với POST) → validate(params) → controller
// Cuối router: đường dẫn / method không khớp → 404 ngay (không rơi xuống meRouter, tránh requireAuth lần hai).
const unmatched: RequestHandler = (req, _res, next) => {
  next(notFound(`Không có route ${req.method} ${req.originalUrl.split("?")[0] ?? ""}`));
};

export const createMcpTokensRouter = ({
  limiter = defaultLimiter,
  demoReadonlyEmails = env.DEMO_READONLY_EMAILS,
}: { limiter?: RequestHandler; demoReadonlyEmails?: readonly string[] } = {}) => {
  const demoGuard = createDemoReadonlyGuard(demoReadonlyEmails, MCP_MESSAGES.demo);
  const router = Router();
  router.use(noStore, requireAuth);
  router.get("/", controller.list);
  router.post("/", limiter, demoGuard, validate(createMcpTokenSchema), controller.create);
  router.delete("/:id", limiter, validate(mcpTokenIdParamSchema, "params"), controller.revoke);
  router.use(unmatched);
  return router;
};

export const mcpTokensRouter = createMcpTokensRouter();

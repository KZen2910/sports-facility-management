import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./quickSearch.controller";
import { quickSearchLimiter as defaultLimiter } from "./quickSearch.rateLimit";
import { quickSearchQuerySchema } from "./quickSearch.schema";

// /api/quick-search – tìm nhanh cho Ctrl+K (design ux-power 2.10). noStore ĐẦU TIÊN: mọi response
// (kể cả 400 / 401 / 403 / 429) không được cache. Khách hàng → 403. Limiter theo tài khoản đặt SAU
// kiểm vai trò (khách 403 không tiêu lượt) và TRƯỚC validate (q sai cũng bị đếm). Nhận limiter làm
// tham số để test dựng router với limiter nhỏ.
export const createQuickSearchRouter = ({
  limiter = defaultLimiter,
}: { limiter?: RequestHandler } = {}) => {
  const router = Router();
  router.use(noStore);
  router.get(
    "/",
    requireAuth,
    requireRole(Role.ADMIN, Role.STAFF),
    limiter,
    validate(quickSearchQuerySchema, "query"),
    controller.search,
  );
  return router;
};

export const quickSearchRouter = createQuickSearchRouter();

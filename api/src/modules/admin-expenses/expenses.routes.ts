import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { createDemoReadonlyGuard } from "../../lib/demoGuard";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./expenses.controller";
import {
  EXPENSE_MESSAGES,
  createBodySchema,
  deleteQuerySchema,
  expenseIdParamSchema,
  listQuerySchema,
  noExpenseSchema,
  updateBodySchema,
} from "./expenses.schema";

// Chi phí theo cụm – tháng (design admin-analytics 2.1, 2.11): 6 route dưới /api/admin/expenses.
//   noStore ĐẦU TIÊN → requireAuth → requireRole(ADMIN) TRƯỚC validate (BR-01).
//   Route ghi E2–E6: thêm demoGuard SAU requireRole, TRƯỚC validate (403 không lộ quy tắc dữ liệu,
//   kể cả body sai – BR-16, mẫu imports.routes.ts). Rate limit chung 300 / 15 phút / IP (app.ts).
//   `/no-expense` khai báo TRƯỚC `/:id` để không bị `:id` nuốt.
export const createAdminExpenseRouter = (
  demoGuard: RequestHandler = createDemoReadonlyGuard(
    env.DEMO_READONLY_EMAILS,
    EXPENSE_MESSAGES.demo,
  ),
) => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  router.get("/", validate(listQuerySchema, "query"), controller.list);
  router.put("/no-expense", demoGuard, validate(noExpenseSchema), controller.markNoExpense);
  router.delete(
    "/no-expense",
    demoGuard,
    validate(noExpenseSchema, "query"),
    controller.unmarkNoExpense,
  );
  router.post("/", demoGuard, validate(createBodySchema), controller.create);
  router.put(
    "/:id",
    demoGuard,
    validate(expenseIdParamSchema, "params"),
    validate(updateBodySchema),
    controller.update,
  );
  router.delete(
    "/:id",
    demoGuard,
    validate(expenseIdParamSchema, "params"),
    validate(deleteQuerySchema, "query"),
    controller.remove,
  );
  return router;
};

export const adminExpenseRouter = createAdminExpenseRouter();

import { type RequestHandler, Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { notFound } from "../../lib/errors";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { staffLimiter as defaultStaffLimiter } from "../staff/staff.rateLimit";
import * as controller from "./tasks.controller";
import { tasksWriteLimiter as defaultWriteLimiter } from "./tasks.rateLimit";
import {
  assigneeQuerySchema,
  boardQuerySchema,
  createBodySchema,
  deleteQuerySchema,
  idParamSchema,
  moveBodySchema,
  transitionBodySchema,
  updateBodySchema,
} from "./tasks.schema";

// Bảng công việc (design tasks 2.1). Hai router:
//   /api/admin/tasks: noStore ĐẦU TIÊN → requireAuth → requireRole(ADMIN)
//     GET:  validate(query | params) → controller ("/assignees" khai báo TRƯỚC "/:id")
//     ghi:  writeLimiter → validate(params) → validate(body | query) → controller
//   /api/staff/tasks: noStore → staffLimiter (instance của /api/staff, 300 / 15 phút / tài khoản,
//     chung bộ đếm) → requireAuth → requireRole(STAFF); transition thêm writeLimiter.
// writeLimiter: MỘT instance chung cho 5 route ghi của cả hai router (120 / 15 phút / tài khoản, đếm
// mọi kết quả kể cả 403 demo – Q12). Demo KHÔNG phải middleware: kiểm ở service (demoTaskViolation)
// vì phụ thuộc người tạo / người làm của việc (Q11). Gắn /api/staff/tasks TRƯỚC /api/staff (app.ts).
// Cuối mỗi router: đường dẫn / method không khớp → 404 NOT_FOUND ngay (review bảo mật L-3), không
// rơi xuống staffRouter (/api/staff) – nếu rơi thì staffLimiter và requireAuth chạy lần hai.
// Cùng body với notFoundHandler chung (đường dẫn đầy đủ)
const unmatched: RequestHandler = (req, _res, next) => {
  next(notFound(`Không có route ${req.method} ${req.originalUrl.split("?")[0] ?? ""}`));
};

export const createTaskRouters = ({
  writeLimiter = defaultWriteLimiter,
  staffLimiter = defaultStaffLimiter,
}: { writeLimiter?: RequestHandler; staffLimiter?: RequestHandler } = {}) => {
  const params = validate(idParamSchema, "params");

  const admin = Router();
  admin.use(noStore, requireAuth, requireRole(Role.ADMIN));
  admin.get("/", validate(boardQuerySchema, "query"), controller.board);
  admin.get("/assignees", validate(assigneeQuerySchema, "query"), controller.assignees);
  admin.get("/:id", params, controller.detail);
  admin.post("/", writeLimiter, validate(createBodySchema), controller.create);
  admin.patch("/:id", writeLimiter, params, validate(updateBodySchema), controller.update);
  admin.post("/:id/move", writeLimiter, params, validate(moveBodySchema), controller.move);
  admin.delete(
    "/:id",
    writeLimiter,
    params,
    validate(deleteQuerySchema, "query"),
    controller.remove,
  );
  admin.use(unmatched);

  const staff = Router();
  staff.use(noStore, staffLimiter, requireAuth, requireRole(Role.STAFF));
  staff.get("/", controller.mine);
  staff.post(
    "/:id/transition",
    writeLimiter,
    params,
    validate(transitionBodySchema),
    controller.transition,
  );
  staff.use(unmatched);

  return { admin, staff };
};

const routers = createTaskRouters();
export const adminTaskRouter = routers.admin;
export const staffTaskRouter = routers.staff;

import { type RequestHandler, Router } from "express";
import { env } from "../../config/env";
import { Role } from "../../generated/prisma/enums";
import { createDemoReadonlyGuard } from "../../lib/demoGuard";
import { noStore } from "../../lib/http";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./people.controller";
import { PEOPLE_DEMO_MESSAGE } from "./people.errors";
import { peopleWriteLimiter as defaultWriteLimiter } from "./people.rateLimit";
import {
  assignVenuesBodySchema,
  createStaffBodySchema,
  customerListQuerySchema,
  customerStatusBodySchema,
  idParamSchema,
  resetPasswordBodySchema,
  staffListQuerySchema,
  staffStatusBodySchema,
} from "./people.schema";

// Quản lý nhân viên, khách hàng (people design 2.1). Hai router, mỗi router:
//   noStore ĐẦU TIÊN → requireAuth → requireRole(ADMIN) (vai trò kiểm trước mọi thứ khác)
//   GET:  validate(query | params) → controller
//   ghi:  demoReadonly → writeLimiter → validate(params) → validate(body) → controller
// demoReadonly chặn Quản lý demo với MỌI tài khoản đích, kể cả seed (Q9), TRƯỚC limiter (403 không
// tốn lượt) và TRƯỚC validate (không lộ schema, không dò được email / id). writeLimiter: MỘT instance
// dùng chung cho 5 route ghi (30 / 15 phút / tài khoản, Q10). Không đụng /api/staff (lịch nhân viên).
const adminOnly = () => {
  const router = Router();
  router.use(noStore, requireAuth, requireRole(Role.ADMIN));
  return router;
};

export const createPeopleRouters = ({
  writeLimiter = defaultWriteLimiter,
  demoReadonlyEmails = env.DEMO_READONLY_EMAILS,
}: { writeLimiter?: RequestHandler; demoReadonlyEmails?: readonly string[] } = {}) => {
  const demoReadonly = createDemoReadonlyGuard(demoReadonlyEmails, PEOPLE_DEMO_MESSAGE);
  const write = [demoReadonly, writeLimiter];
  const params = validate(idParamSchema, "params");

  // /api/admin/staff
  const staff = adminOnly();
  staff.get("/", validate(staffListQuerySchema, "query"), controller.listStaff);
  staff.post("/", ...write, validate(createStaffBodySchema), controller.createStaff);
  staff.put(
    "/:id/venues",
    ...write,
    params,
    validate(assignVenuesBodySchema),
    controller.assignVenues,
  );
  staff.post(
    "/:id/reset-password",
    ...write,
    params,
    validate(resetPasswordBodySchema),
    controller.resetPassword,
  );
  staff.patch(
    "/:id/status",
    ...write,
    params,
    validate(staffStatusBodySchema),
    controller.setStaffStatus,
  );

  // /api/admin/customers
  const customers = adminOnly();
  customers.get("/", validate(customerListQuerySchema, "query"), controller.listCustomers);
  customers.get("/:id", params, controller.getCustomer);
  customers.patch(
    "/:id/status",
    ...write,
    params,
    validate(customerStatusBodySchema),
    controller.setCustomerStatus,
  );

  return { staff, customers };
};

const routers = createPeopleRouters();
export const adminStaffRouter = routers.staff;
export const adminCustomerRouter = routers.customers;

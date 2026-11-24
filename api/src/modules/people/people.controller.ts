import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import { NO_STORE, sendJson } from "../../lib/http";
import * as customers from "./people.customer.service";
import type {
  AssignVenuesBody,
  CreateStaffBody,
  CustomerListQuery,
  CustomerStatusBody,
  IdParam,
  StaffListQuery,
  StaffStatusBody,
} from "./people.schema";
import * as staff from "./people.staff.service";

// Controller chỉ đọc request (đã qua requireAuth + requireRole(ADMIN) + demo guard + limiter +
// validate) và trả response. Người thao tác LUÔN là req.user (BR-02), không lấy từ body / query /
// header. Mọi response no-store (email, SĐT, mật khẩu tạm). KHÔNG log body / mật khẩu tạm.

const adminIdOf = (req: Request): number => {
  if (!req.user) throw unauthorized();
  return req.user.id;
};
const idOf = (req: Request): number => (req.validated?.params as IdParam).id;

// GET /api/admin/staff
export const listStaff = async (req: Request, res: Response) => {
  const query = req.validated?.query as StaffListQuery;
  sendJson(res, await staff.listStaff(query, adminIdOf(req)), NO_STORE);
};

// POST /api/admin/staff → 201 { data: { staff, temporaryPassword } }
export const createStaff = async (req: Request, res: Response) => {
  const data = await staff.createStaff(req.body as CreateStaffBody, adminIdOf(req));
  res.status(201);
  sendJson(res, { data }, NO_STORE);
};

// PUT /api/admin/staff/:id/venues → { data: StaffItem }
export const assignVenues = async (req: Request, res: Response) => {
  const data = await staff.assignVenues(idOf(req), req.body as AssignVenuesBody, adminIdOf(req));
  sendJson(res, { data }, NO_STORE);
};

// POST /api/admin/staff/:id/reset-password → { data: { id, temporaryPassword } }
// Không cần mã Quản lý: requireAuth + requireRole(ADMIN) đã kiểm người thao tác, service không ghi
// người đặt lại (design 2.7).
export const resetPassword = async (req: Request, res: Response) => {
  sendJson(res, { data: await staff.resetStaffPassword(idOf(req)) }, NO_STORE);
};

// PATCH /api/admin/staff/:id/status → { data: StaffItem }
export const setStaffStatus = async (req: Request, res: Response) => {
  const { isActive } = req.body as StaffStatusBody;
  sendJson(
    res,
    { data: await staff.setStaffStatus(idOf(req), isActive, adminIdOf(req)) },
    NO_STORE,
  );
};

// GET /api/admin/customers
export const listCustomers = async (req: Request, res: Response) => {
  const query = req.validated?.query as CustomerListQuery;
  sendJson(res, await customers.listCustomers(query, adminIdOf(req), new Date()), NO_STORE);
};

// GET /api/admin/customers/:id
export const getCustomer = async (req: Request, res: Response) => {
  sendJson(res, await customers.getCustomer(idOf(req), adminIdOf(req), new Date()), NO_STORE);
};

// PATCH /api/admin/customers/:id/status → { data: { customer, cancelledCount } }
export const setCustomerStatus = async (req: Request, res: Response) => {
  const body = req.body as CustomerStatusBody;
  const data = await customers.setCustomerStatus(idOf(req), body, adminIdOf(req), new Date());
  sendJson(res, { data }, NO_STORE);
};

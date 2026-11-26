import type { Request, Response } from "express";
import { NO_STORE, sendJson } from "../../lib/http";
import type { OccupancyQuery, VenueQuery } from "./dashboard.schema";
import * as service from "./dashboard.service";

// Controller chỉ đọc query (đã qua noStore → requireAuth → requireRole(ADMIN) → validate) và trả
// response no-store (khối sắp diễn ra có họ tên khách – BR-01). "Bây giờ" lấy ở đây, truyền vào
// service để test cố định giờ.

// GET /api/admin/dashboard/revenue
export const revenue = async (req: Request, res: Response) => {
  const query = req.validated?.query as VenueQuery;
  sendJson(res, await service.getRevenue(query, new Date()), NO_STORE);
};

// GET /api/admin/dashboard/today
export const today = async (req: Request, res: Response) => {
  const query = req.validated?.query as VenueQuery;
  sendJson(res, await service.getToday(query, new Date()), NO_STORE);
};

// GET /api/admin/dashboard/occupancy
export const occupancy = async (req: Request, res: Response) => {
  const query = req.validated?.query as OccupancyQuery;
  sendJson(res, await service.getOccupancy(query, new Date()), NO_STORE);
};

// GET /api/admin/dashboard/overdue-tasks – không nhận tham số (tham số lạ bị bỏ qua)
export const overdueTasks = async (_req: Request, res: Response) => {
  sendJson(res, await service.getOverdueTasks(new Date()), NO_STORE);
};

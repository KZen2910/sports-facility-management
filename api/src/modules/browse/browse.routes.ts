import { type RequestHandler, Router } from "express";
import { validate } from "../../middlewares/validate";
import { courtIdParamSchema } from "../bookings/booking.schema";
import * as controller from "./browse.controller";
import { availabilityQuery, listVenuesQuery, slugParamSchema } from "./browse.schema";

// Route tra cứu công khai (design venue-browse 2): chỉ GET, không requireAuth (BR-01), không đọc
// cookie. Mount ở /api/sports, /api/venues, /api/sitemap – khác tiền tố /api/admin/*, /api/auth/*.

// Đặt ĐẦU mỗi router: mọi response (kể cả 400 từ validate, 404 / 500 qua errorHandler) mặc định
// không được cache; chỉ response 200 mới được controller ghi đè (Q-QA-11).
const noStore: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", controller.NO_STORE);
  next();
};

// GET /api/sports
export const publicSportRouter = Router();
publicSportRouter.use(noStore);
publicSportRouter.get("/", controller.listSports);

// GET /api/venues, /api/venues/:slug, /api/venues/:slug/availability
export const publicVenueRouter = Router();
publicVenueRouter.use(noStore);
publicVenueRouter.get("/", validate(listVenuesQuery, "query"), controller.listVenues);
publicVenueRouter.get("/:slug", validate(slugParamSchema, "params"), controller.getVenue);
publicVenueRouter.get(
  "/:slug/availability",
  validate(slugParamSchema, "params"),
  validate(availabilityQuery, "query"),
  controller.getAvailability,
);

// GET /api/sitemap/venues
export const sitemapRouter = Router();
sitemapRouter.use(noStore);
sitemapRouter.get("/venues", controller.listSitemapVenues);

// GET /api/courts/:id/booking-context (design booking 2.5) – khác tiền tố /api/admin/courts.
// `:id` chỉ nhận số nguyên dương / chuỗi chữ số (positiveIntId): "1e1", "0x10" → 400.
export const publicCourtRouter = Router();
publicCourtRouter.use(noStore);
publicCourtRouter.get(
  "/:id/booking-context",
  validate(courtIdParamSchema, "params"),
  controller.getBookingContext,
);

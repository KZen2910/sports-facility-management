import { Router } from "express";
import { courtIdParamSchema } from "../../lib/commonSchemas";
import { noStore } from "../../lib/http";
import { methodNotAllowed } from "../../lib/errors";
import { validate } from "../../middlewares/validate";
import * as controller from "./browse.controller";
import { availabilityQuery, listVenuesQuery, slugParamSchema } from "./browse.schema";
import { availabilityGate } from "./slots.rateLimit";
import { slotsStream } from "./slots.stream";

// Route tra cứu công khai (design venue-browse 2): chỉ GET, không requireAuth (BR-01), không đọc
// cookie. Mount ở /api/sports, /api/venues, /api/sitemap – khác tiền tố /api/admin/*, /api/auth/*.

// noStore (lib/http) đặt ĐẦU mỗi router: mọi response (kể cả 400 từ validate, 404 / 500 qua
// errorHandler) mặc định không được cache; chỉ response 200 mới được controller ghi đè (Q-QA-11).

// GET /api/sports
export const publicSportRouter = Router();
publicSportRouter.use(noStore);
publicSportRouter.get("/", controller.listSports);

// GET /api/venues, /api/venues/:slug, /api/venues/:slug/availability(/stream)
export const publicVenueRouter = Router();
publicVenueRouter.use(noStore);
publicVenueRouter.get("/", validate(listVenuesQuery, "query"), controller.listVenues);
publicVenueRouter.get("/:slug", validate(slugParamSchema, "params"), controller.getVenue);
publicVenueRouter.get(
  "/:slug/availability",
  availabilityGate, // trần toàn tiến trình: quá 100 request đang chạy → 503 SERVER_BUSY
  validate(slugParamSchema, "params"),
  validate(availabilityQuery, "query"),
  controller.getAvailability,
);
// Luồng SSE công khai của lưới giờ (realtime-slots). HEAD → 405: Express cho GET nhận cả HEAD và sẽ
// mở luồng. Rate limit riêng ở app.ts (withSlotsIpLimit).
publicVenueRouter.head("/:slug/availability/stream", (_req, res, next) => {
  res.set("Allow", "GET");
  next(methodNotAllowed());
});
publicVenueRouter.get(
  "/:slug/availability/stream",
  validate(slugParamSchema, "params"),
  slotsStream,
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

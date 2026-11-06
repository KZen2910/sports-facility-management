import { Router } from "express";
import { Role } from "../../generated/prisma/enums";
import { requireAuth, requireRole } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { createBookingSchema } from "./booking.schema";
import * as controller from "./booking.controller";

export const bookingRouter = Router();

// POST /api/bookings – khách đặt sân
bookingRouter.post(
  "/",
  requireAuth,
  requireRole(Role.CUSTOMER),
  validate(createBookingSchema),
  controller.create,
);

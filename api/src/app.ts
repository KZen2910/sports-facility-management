import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { bookingRouter } from "./modules/bookings/booking.routes";

export const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: env.allowedOrigins, // chỉ các frontend của dự án được gọi API
    credentials: true, // cho phép gửi cookie đăng nhập
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// Giới hạn chung: 300 request / 15 phút / IP. Route đăng nhập sẽ có giới hạn chặt hơn.
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/bookings", bookingRouter);
// Tuần 1: app.use("/api/auth", authRouter);
// Tuần 2: app.use("/api/venues", venueRouter);
// Tuần 5: app.use("/api/tasks", taskRouter);

app.use(notFoundHandler);
app.use(errorHandler);

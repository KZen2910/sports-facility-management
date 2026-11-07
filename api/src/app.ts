import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { authRouter } from "./modules/auth/auth.routes";
import { globalLimiter } from "./modules/auth/auth.rateLimit";
import { bookingRouter } from "./modules/bookings/booking.routes";

export const app = express();

app.disable("x-powered-by");
// Số lớp proxy được tin để lấy IP thật của client (rate limit theo IP). Mặc định 0.
app.set("trust proxy", env.TRUST_PROXY);
app.use(helmet());
app.use(
  cors({
    origin: env.allowedOrigins, // chỉ các frontend của dự án được gọi API
    credentials: true, // cho phép gửi cookie đăng nhập
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

// Giới hạn chung: 300 request / 15 phút / IP, trả JSON như các lỗi khác.
// Route đăng nhập, đăng ký có giới hạn chặt hơn (modules/auth/auth.rateLimit.ts).
app.use("/api", globalLimiter);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/bookings", bookingRouter);
// Tuần 2: app.use("/api/venues", venueRouter);
// Tuần 5: app.use("/api/tasks", taskRouter);

app.use(notFoundHandler);
app.use(errorHandler);

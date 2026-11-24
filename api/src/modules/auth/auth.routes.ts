import { type RequestHandler, Router } from "express";
import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./auth.controller";
import {
  loginEmailLimiter as defaultLoginEmailLimiter,
  loginLimiter as defaultLoginLimiter,
  registerLimiter,
} from "./auth.rateLimit";
import { loginSchema, registerSchema } from "./auth.schema";

// Nhận limiter đăng nhập làm tham số để test dựng router với hạn mức nhỏ (people L-1).
export const createAuthRouter = ({
  loginLimiter = defaultLoginLimiter,
  loginEmailLimiter = defaultLoginEmailLimiter,
}: { loginLimiter?: RequestHandler; loginEmailLimiter?: RequestHandler } = {}) => {
  const router = Router();
  // Limiter IP đặt trước validate để cả request sai dữ liệu cũng bị đếm.
  router.post("/register", registerLimiter, validate(registerSchema), controller.register);
  // Đăng nhập: limiter IP → validate → limiter theo email (cần email đã chuẩn hoá, people L-1).
  router.post("/login", loginLimiter, validate(loginSchema), loginEmailLimiter, controller.login);
  router.post("/logout", controller.logout);
  router.get("/me", requireAuth, controller.me);
  return router;
};

export const authRouter = createAuthRouter();

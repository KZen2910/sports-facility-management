import { type RequestHandler, Router } from "express";
import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./auth.controller";
import {
  forgotPasswordLimiter as defaultForgotLimiter,
  loginEmailLimiter as defaultLoginEmailLimiter,
  loginLimiter as defaultLoginLimiter,
  registerLimiter,
  resetPasswordLimiter as defaultResetLimiter,
} from "./auth.rateLimit";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "./auth.schema";

// Nhận limiter làm tham số để test dựng router với hạn mức nhỏ (people L-1, forgot-password-otp BE-5).
export const createAuthRouter = ({
  loginLimiter = defaultLoginLimiter,
  loginEmailLimiter = defaultLoginEmailLimiter,
  forgotLimiter = defaultForgotLimiter,
  resetLimiter = defaultResetLimiter,
}: {
  loginLimiter?: RequestHandler;
  loginEmailLimiter?: RequestHandler;
  forgotLimiter?: RequestHandler;
  resetLimiter?: RequestHandler;
} = {}) => {
  const router = Router();
  // Limiter IP đặt trước validate để cả request sai dữ liệu cũng bị đếm.
  router.post("/register", registerLimiter, validate(registerSchema), controller.register);
  // Đăng nhập: limiter IP → validate → limiter theo email (cần email đã chuẩn hoá, people L-1).
  router.post("/login", loginLimiter, validate(loginSchema), loginEmailLimiter, controller.login);
  router.post("/logout", controller.logout);
  // Quên mật khẩu bằng OTP (ADR-0031): công khai, limiter riêng đứng TRƯỚC validate (request sai dữ liệu
  // cũng bị đếm). Không requireAuth, không demoGuard: tài khoản demo xử lý trong service để response
  // không khác các trường hợp khác (BR-12).
  router.post(
    "/forgot-password",
    forgotLimiter,
    validate(forgotPasswordSchema),
    controller.forgotPassword,
  );
  router.post(
    "/reset-password",
    resetLimiter,
    validate(resetPasswordSchema),
    controller.resetPasswordHandler,
  );
  router.get("/me", requireAuth, controller.me);
  return router;
};

export const authRouter = createAuthRouter();

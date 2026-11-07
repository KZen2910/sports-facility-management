import { Router } from "express";
import { requireAuth } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import * as controller from "./auth.controller";
import { loginLimiter, registerLimiter } from "./auth.rateLimit";
import { loginSchema, registerSchema } from "./auth.schema";

export const authRouter = Router();

// Limiter đặt trước validate để cả request sai dữ liệu cũng bị đếm.
authRouter.post("/register", registerLimiter, validate(registerSchema), controller.register);
authRouter.post("/login", loginLimiter, validate(loginSchema), controller.login);
authRouter.post("/logout", controller.logout);
authRouter.get("/me", requireAuth, controller.me);

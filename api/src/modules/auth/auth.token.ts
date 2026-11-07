import jwt from "jsonwebtoken";
import type { Role } from "../../generated/prisma/enums";
import { env } from "../../config/env";
import { SESSION_DAYS } from "../../lib/authCookie";

// Payload chỉ có `sub` (id) và `role`. Server KHÔNG tin `role` này (requireAuth đọc vai trò từ DB);
// giữ lại để frontend có thể đọc nếu cần. Không log token.
export const signAccessToken = (user: { id: number; role: Role }): string =>
  jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: String(user.id),
    expiresIn: `${SESSION_DAYS}d`,
    algorithm: "HS256",
  });

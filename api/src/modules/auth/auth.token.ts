import jwt from "jsonwebtoken";
import type { Role } from "../../generated/prisma/enums";
import { env } from "../../config/env";
import { SESSION_DAYS } from "../../lib/authCookie";

// Payload: `sub` (id), `role`, `tv` (token_version của user lúc ký – ADR-0008).
// Server KHÔNG tin `role` này (requireAuth đọc vai trò từ DB); giữ lại để frontend có thể đọc nếu
// cần. `tv` được requireAuth so với users.token_version: đổi mật khẩu tăng cột này nên mọi token cũ
// bị từ chối. Không log token.
export type TokenSubject = { id: number; role: Role; tokenVersion: number };

export const signAccessToken = (user: TokenSubject): string =>
  jwt.sign({ role: user.role, tv: user.tokenVersion }, env.JWT_SECRET, {
    subject: String(user.id),
    expiresIn: `${SESSION_DAYS}d`,
    algorithm: "HS256",
  });

import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import type { LoginInput, RegisterInput } from "./auth.schema";
import * as authService from "./auth.service";
import { clearAuthCookie, setAuthCookie } from "../../lib/authCookie";
import { signAccessToken } from "./auth.token";
import { hub } from "../../lib/realtime/hub";
import { sessionKeyOf } from "../chat/chat.shared";

// Controller chỉ đọc request, gọi service và đặt cookie / trả response.
// req.body đã qua validate(schema) nên đúng kiểu và đã bỏ trường lạ.

// Đăng ký xong đăng nhập luôn (BR-08). Đang đăng nhập vẫn đăng ký được: cookie mới thay cookie cũ.
export const register = async (req: Request, res: Response) => {
  const { user, tokenVersion } = await authService.register(req.body as RegisterInput);
  setAuthCookie(res, signAccessToken({ id: user.id, role: user.role, tokenVersion }));
  res.status(201).json({ data: user });
};

export const login = async (req: Request, res: Response) => {
  const { user, tokenVersion } = await authService.login(req.body as LoginInput);
  setAuthCookie(res, signAccessToken({ id: user.id, role: user.role, tokenVersion }));
  res.json({ data: user });
};

// Luôn thành công, kể cả khi không có phiên hoặc phiên đã hết hạn (AC-03.3).
export const logout = (req: Request, res: Response) => {
  // Đóng các luồng SSE (live-chat) của đúng phiên này: JWT vẫn hợp lệ tới khi hết hạn nên không thể
  // chỉ chờ requireAuth (T-3)
  const sessionKey = sessionKeyOf(req);
  if (sessionKey) hub.closeSession(sessionKey);
  clearAuthCookie(res);
  res.status(204).end();
};

export const me = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const user = await authService.getMe(req.user.id);
  res.json({ data: user });
};

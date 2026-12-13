import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import type { LoginInput, RegisterInput } from "./auth.schema";
import * as authService from "./auth.service";
import type { PublicUser } from "./auth.service";
import { ACCESS_TOKEN_COOKIE, clearAuthCookie, setAuthCookie } from "../../lib/authCookie";
import { env } from "../../config/env";
import { createDemoCheck } from "../../lib/demoGuard";
import { logger } from "../../lib/logger";
import { sessionMetaOf } from "../../lib/sessions/meta";
import { createSession, revokeOwnSession } from "../../lib/sessions/sessions";
import { claimsFromToken } from "../../middlewares/auth";
import { signAccessToken } from "./auth.token";
import { hub } from "../../lib/realtime/hub";

// Tài khoản demo không bị trần 10 phiên (TQ-10): cùng hàm kiểm với guard chặn ghi
const isDemoAccountId = createDemoCheck(env.DEMO_READONLY_EMAILS);

// Controller chỉ đọc request, gọi service và đặt cookie / trả response.
// req.body đã qua validate(schema) nên đúng kiểu và đã bỏ trường lạ.

// Cookie đang gửi kèm (nếu hợp lệ về chữ ký, hạn, `tv` và `sid`) → mã phiên cần thay (design 9.4.2):
// đăng nhập lại / đăng ký khi đang đăng nhập thu hồi phiên đó, kể cả của tài khoản KHÁC (PM chốt
// 2026-12-13): cookie đã ký hợp lệ là bằng chứng sở hữu, và phiên đó không còn dùng được từ trình duyệt này.
const replaceSidOf = (req: Request): string | undefined => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") return undefined;
  return claimsFromToken(token)?.sid;
};

const startSession = async (
  req: Request,
  res: Response,
  { user, tokenVersion }: { user: PublicUser; tokenVersion: number },
) => {
  const session = await createSession(user.id, sessionMetaOf(req), {
    capExempt: await isDemoAccountId(user.id),
    replaceSid: replaceSidOf(req),
  });
  setAuthCookie(
    res,
    signAccessToken({ id: user.id, role: user.role, tokenVersion, sessionId: session.sid }),
  );
};

// Đăng ký xong đăng nhập luôn (BR-08). Đang đăng nhập vẫn đăng ký được: cookie mới thay cookie cũ.
// Đăng ký gồm 2 bước (tạo user, tạo phiên); bước 2 lỗi → 500, tài khoản đã tạo, đăng nhập lại được.
export const register = async (req: Request, res: Response) => {
  const result = await authService.register(req.body as RegisterInput);
  await startSession(req, res, result);
  res.status(201).json({ data: result.user });
};

export const login = async (req: Request, res: Response) => {
  const result = await authService.login(req.body as LoginInput);
  await startSession(req, res, result);
  res.json({ data: result.user });
};

// Luôn 204, kể cả khi không có phiên, phiên đã hết hạn, cookie giả hoặc DB lỗi (AC-03.3). Chỉ khi cookie
// qua kiểm chữ ký mới thu hồi phiên ở máy chủ (cookie giả không thu hồi được phiên người khác) và đóng
// các luồng SSE của đúng phiên đó (T-3).
export const logout = async (req: Request, res: Response) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  const claims = typeof token === "string" && token !== "" ? claimsFromToken(token) : null;
  if (claims) {
    try {
      await revokeOwnSession(claims.id, claims.sid);
    } catch (err) {
      logger.warn(
        { event: "sessions.logout", causeName: err instanceof Error ? err.name : "unknown" },
        "sessions.logout không thu hồi được phiên",
      );
    }
    hub.closeSession(claims.sid);
  }
  clearAuthCookie(res);
  res.status(204).end();
};

export const me = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const user = await authService.getMe(req.user.id);
  res.json({ data: user });
};

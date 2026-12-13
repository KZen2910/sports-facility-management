import type { Request, Response } from "express";
import { unauthorized } from "../../lib/errors";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from "./auth.schema";
import * as authService from "./auth.service";
import type { PublicUser } from "./auth.service";
import { ACCESS_TOKEN_COOKIE, clearAuthCookie, setAuthCookie } from "../../lib/authCookie";
import { env } from "../../config/env";
import { createDemoCheck } from "../../lib/demoGuard";
import { logger } from "../../lib/logger";
import { sessionMetaOf } from "../../lib/sessions/meta";
import {
  DEMO_MAX_ACTIVE_SESSIONS,
  MAX_ACTIVE_SESSIONS,
  cookieMatchesSession,
  createSession,
  revokeOwnSession,
} from "../../lib/sessions/sessions";
import { claimsFromToken } from "../../middlewares/auth";
import { signAccessToken } from "./auth.token";
import { hub } from "../../lib/realtime/hub";
import { scheduleCodeRequest } from "./passwordReset.jobs";
import { resetPassword } from "./passwordReset.service";

// Tài khoản demo có trần riêng 200 thay cho 10 (TQ-10, L-4): cùng hàm kiểm với guard chặn ghi
const isDemoAccountId = createDemoCheck(env.DEMO_READONLY_EMAILS);

// Controller chỉ đọc request, gọi service và đặt cookie / trả response.
// req.body đã qua validate(schema) nên đúng kiểu và đã bỏ trường lạ.

// Cookie đang gửi kèm (hợp lệ về chữ ký, hạn, `tv` và `sid`, VÀ `tv` còn khớp users.token_version) → mã phiên
// cần thay (design 9.4.2): đăng nhập lại / đăng ký khi đang đăng nhập thu hồi phiên đó, kể cả của tài khoản
// KHÁC (PM chốt 2026-12-13): cookie đã ký hợp lệ là bằng chứng sở hữu. Cookie cũ (`tv` lỗi thời sau đổi
// mật khẩu, cùng `sid`) KHÔNG còn là bằng chứng nên không thu hồi được phiên hiện tại (M-1). DB lỗi → bỏ qua.
const claimsOf = (req: Request) => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  return typeof token === "string" && token !== "" ? claimsFromToken(token) : null;
};

const replaceSidOf = async (req: Request): Promise<string | undefined> => {
  const claims = claimsOf(req);
  if (!claims) return undefined;
  try {
    return (await cookieMatchesSession(claims)) ? claims.sid : undefined;
  } catch (error) {
    logger.warn(
      {
        event: "sessions.replaceSid",
        causeName: error instanceof Error ? error.name : typeof error,
      },
      "Không kiểm tra được cookie cũ khi đăng nhập, bỏ qua việc thay phiên",
    );
    return undefined;
  }
};

const startSession = async (
  req: Request,
  res: Response,
  { user, tokenVersion }: { user: PublicUser; tokenVersion: number },
) => {
  const session = await createSession(user.id, sessionMetaOf(req), {
    maxActive: (await isDemoAccountId(user.id)) ? DEMO_MAX_ACTIVE_SESSIONS : MAX_ACTIVE_SESSIONS,
    replaceSid: await replaceSidOf(req),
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
  const claims = claimsOf(req);
  if (claims) {
    // Cookie cũ / phiên đã thu hồi → false → không đóng SSE (cookie cũ không đụng được phiên hiện tại, M-1);
    // DB lỗi → vẫn đóng SSE của sid này
    let close = true;
    try {
      close = await revokeOwnSession(claims);
    } catch (err) {
      logger.warn(
        { event: "sessions.logout", causeName: err instanceof Error ? err.name : "unknown" },
        "sessions.logout không thu hồi được phiên",
      );
    }
    if (close) hub.closeSession(claims.sid);
  }
  clearAuthCookie(res);
  res.status(204).end();
};

export const me = async (req: Request, res: Response) => {
  if (!req.user) throw unauthorized();
  const user = await authService.getMe(req.user.id);
  res.json({ data: user });
};

// Gửi mã OTP đặt lại mật khẩu (forgot-password-otp, ADR-0031): 202 + cùng một body cho MỌI email đúng
// định dạng, gửi TRƯỚC mọi truy vấn phụ thuộc tài khoản; việc tìm user / tạo mã / gửi email chạy nền
// sau đó nên thời gian phản hồi không lộ email có tồn tại hay không.
export const forgotPassword = (req: Request, res: Response) => {
  const { email } = req.body as ForgotPasswordInput;
  res
    .set("Cache-Control", "no-store")
    .status(202)
    .json({ data: { accepted: true } });
  scheduleCodeRequest(email);
};

// Đặt lại mật khẩu: 204 + xoá cookie (như /logout). Không tự đăng nhập, không cấp cookie mới (Q3). Nếu
// trình duyệt đang đăng nhập thì phiên đó đã bị thu hồi ở DB nên xoá luôn cookie.
export const resetPasswordHandler = async (req: Request, res: Response) => {
  await resetPassword(req.body as ResetPasswordInput);
  clearAuthCookie(res);
  res.status(204).end();
};

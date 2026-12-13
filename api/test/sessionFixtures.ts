import type { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { newSessionCode } from "../src/lib/sessions/sessions";
import { signAccessToken } from "../src/modules/auth/auth.token";

// Cookie phiên cho test (account-tabs ADR-0030): requireAuth tra dòng `sessions`, nên cookie ký tay phải
// có dòng phiên thật. Mỗi lần gọi tạo MỘT phiên mới (không áp trần 10, không qua /login cho nhanh).
// `tokenVersion` mặc định 0 (user mới tạo); truyền user từ Prisma thì dùng giá trị thật (ADR-0008).
// Phiên bị xoá cùng user (khoá ngoại CASCADE) nên cleanupTestUsers không cần dọn riêng.
export type SessionUser = { id: number; role: Role; tokenVersion?: number };

export const createTestSession = async (
  userId: number,
  opts: { expiresAt?: Date; browser?: string; os?: string; ipPrefix?: string } = {},
): Promise<{ sid: string; publicId: string }> => {
  const sid = newSessionCode();
  const publicId = newSessionCode();
  await prisma.session.create({
    data: {
      id: sid,
      publicId,
      userId,
      browser: opts.browser ?? null,
      os: opts.os ?? null,
      ipPrefix: opts.ipPrefix ?? null,
      expiresAt: opts.expiresAt ?? new Date(Date.now() + 7 * 24 * 3_600_000),
    },
    select: { id: true },
  });
  return { sid, publicId };
};

export const sessionCookieFor = async (user: SessionUser): Promise<string> => {
  const { sid } = await createTestSession(user.id);
  return `access_token=${signAccessToken({
    id: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion ?? 0,
    sessionId: sid,
  })}`;
};

// Cookie + mã phiên (test cần biết sid / publicId)
export const sessionWithCookie = async (user: SessionUser) => {
  const created = await createTestSession(user.id);
  const cookie = `access_token=${signAccessToken({
    id: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion ?? 0,
    sessionId: created.sid,
  })}`;
  return { ...created, cookie };
};

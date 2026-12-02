import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../../config/env";
import { ACCESS_TOKEN_COOKIE } from "../../lib/authCookie";
import { emailSet } from "../../lib/demoViewer";
import { prisma } from "../../lib/prisma";
import { SEED_ACCOUNT_EMAILS } from "../../lib/seedAccounts";
import { clientKey } from "../../middlewares/rateLimit";

// Tài khoản demo dùng chung (TB-1): trên bản demo công khai nhiều người cùng đăng nhập một tài khoản
// seed / demo, nên hạn mức theo TÀI KHOẢN và trần 5 luồng / tài khoản bị một người phá cho mọi người.
// Với các tài khoản này khoá đếm và nhóm luồng gồm cả IP (clientKey): `user:<id>:<ip>`.
// "Dùng chung" = chế độ demo bật (DEMO_READONLY_EMAILS khác rỗng) VÀ email nằm trong
// DEMO_READONLY_EMAILS hoặc SEED_ACCOUNT_EMAILS. Máy dev / test / production thật: luôn false, không
// chạy câu SQL nào.

const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 5000;
const cache = new Map<number, { shared: boolean; at: number }>();

export const resetSharedAccountCache = (): void => cache.clear();

export const isDemoModeOn = (demoEmails: readonly string[] = env.DEMO_READONLY_EMAILS): boolean =>
  emailSet(demoEmails).size > 0;

// Đọc DB (có cache 10 phút). Demo tắt → false ngay, không SQL.
export const isSharedAccount = async (
  userId: number,
  now: number = Date.now(),
  demoEmails: readonly string[] = env.DEMO_READONLY_EMAILS,
  seedEmails: readonly string[] = SEED_ACCOUNT_EMAILS,
): Promise<boolean> => {
  const demo = emailSet(demoEmails);
  if (demo.size === 0) return false;
  const hit = cache.get(userId);
  if (hit && now - hit.at < TTL_MS) return hit.shared;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const email = user?.email.toLowerCase();
  const shared = email !== undefined && (demo.has(email) || emailSet(seedEmails).has(email));
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(userId, { shared, at: now });
  return shared;
};

// Dùng sau requireAuth: nạp cache để các limiter (đồng bộ) biết tài khoản có dùng chung không
export const markSharedAccount = async (req: Request, _res: Response, next: NextFunction) => {
  if (req.user) await isSharedAccount(req.user.id);
  next();
};

export const isSharedAccountCached = (userId: number): boolean => {
  const hit = cache.get(userId);
  return hit !== undefined && hit.shared;
};

// Khoá đếm / nhóm luồng của một tài khoản: thêm IP khi là tài khoản dùng chung
export const accountKey = (userId: number, shared: boolean, req: Request): string =>
  shared ? `user:${userId}:${clientKey(req)}` : `user:${userId}`;

// Mã băm JWT phiên (không lưu token thô trong bộ nhớ hub), T-3
export const sessionKeyOf = (req: Request): string | undefined => {
  const token: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
  if (typeof token !== "string" || token === "") return undefined;
  return createHash("sha256").update(token).digest("hex");
};

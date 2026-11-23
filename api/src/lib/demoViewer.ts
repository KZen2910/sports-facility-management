import { env } from "../config/env";
import { prisma } from "./prisma";
import { SEED_ACCOUNT_EMAILS } from "./seedAccounts";

// Người xem là tài khoản demo chỉ đọc (DEMO_READONLY_EMAILS, my-account M1) hay không, và id các tài
// khoản seed (admin-bookings, review bảo mật C-1 / TB-1). Bản demo công khai dùng chung mật khẩu
// demo nên ai cũng đăng nhập được Quản lý / Nhân viên demo; khách thật đăng ký trên bản demo không
// được để lộ email, số điện thoại, hay bị người lạ huỷ đơn.
//
// MỘT câu SQL: người xem + các tài khoản seed. DEMO_READONLY_EMAILS rỗng (máy dev, test, bản không
// phải demo) → không chạy câu nào, hành vi như trước.

export type DemoViewer = {
  isDemo: boolean;
  seedUserIds: ReadonlySet<number>;
};

export const NOT_DEMO: DemoViewer = { isDemo: false, seedUserIds: new Set() };

export const loadDemoViewer = async (
  viewerId: number,
  demoEmails: readonly string[] = env.DEMO_READONLY_EMAILS,
  seedEmails: readonly string[] = SEED_ACCOUNT_EMAILS,
): Promise<DemoViewer> => {
  const demo = new Set(demoEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  if (demo.size === 0) return NOT_DEMO;
  const seed = new Set(seedEmails.map((e) => e.toLowerCase()));
  const users = await prisma.user.findMany({
    where: { OR: [{ id: viewerId }, { email: { in: [...seed] } }] },
    select: { id: true, email: true },
  });
  const viewer = users.find((u) => u.id === viewerId);
  if (!viewer || !demo.has(viewer.email.toLowerCase())) return NOT_DEMO;
  return {
    isDemo: true,
    seedUserIds: new Set(users.filter((u) => seed.has(u.email.toLowerCase())).map((u) => u.id)),
  };
};

// Che liên hệ của khách `userId` với người xem này không: chỉ khi người xem là demo VÀ khách không
// phải tài khoản seed.
export const hidesContactOf = (viewer: DemoViewer, userId: number): boolean =>
  viewer.isDemo && !viewer.seedUserIds.has(userId);

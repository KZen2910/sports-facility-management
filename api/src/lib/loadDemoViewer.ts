import { env } from "../config/env";
import { type DemoViewer, NOT_DEMO } from "./demoViewer";
import { prisma } from "./prisma";
import { SEED_ACCOUNT_EMAILS } from "./seedAccounts";

// Người xem có phải tài khoản demo không + id các tài khoản seed (admin-bookings C-1, TB-1).
// MỘT câu SQL: người xem + các tài khoản seed. DEMO_READONLY_EMAILS rỗng (máy dev, test, bản không
// phải demo) → không chạy câu nào, hành vi như trước.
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

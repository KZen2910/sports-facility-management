import { env } from "../config/env";
import { type DemoViewer, NOT_DEMO, emailSet, isDemoAccount } from "./demoViewer";
import type { PrismaClient } from "../generated/prisma/client";
import { prisma } from "./prisma";
import { SEED_ACCOUNT_EMAILS } from "./seedAccounts";

// Người xem có phải tài khoản demo không (isDemoAccount – people H-1) + id các tài khoản seed
// (admin-bookings C-1, TB-1). MỘT câu SQL: người xem + các tài khoản seed. DEMO_READONLY_EMAILS rỗng
// (máy dev, test, bản không phải demo) → không chạy câu nào, hành vi như trước.
export const loadDemoViewer = async (
  viewerId: number,
  demoEmails: readonly string[] = env.DEMO_READONLY_EMAILS,
  seedEmails: readonly string[] = SEED_ACCOUNT_EMAILS,
  db: Pick<PrismaClient, "user"> = prisma, // prisma thường hoặc client của transaction (xuất Excel)
): Promise<DemoViewer> => {
  const demo = emailSet(demoEmails);
  if (demo.size === 0) return NOT_DEMO;
  const seed = emailSet(seedEmails);
  const users = await db.user.findMany({
    where: { OR: [{ id: viewerId }, { email: { in: [...seed] } }] },
    select: { id: true, email: true, role: true },
  });
  const viewer = users.find((u) => u.id === viewerId);
  if (!viewer || !isDemoAccount(viewer, demo, seed)) return NOT_DEMO;
  return {
    isDemo: true,
    seedUserIds: new Set(users.filter((u) => seed.has(u.email.toLowerCase())).map((u) => u.id)),
  };
};

// Như loadDemoViewer nhưng cho NHIỀU người xem trong MỘT câu SQL (tránh N+1 khi tạo thông báo cho nhiều
// người nhận). Chỉ trả những người xem LÀ tài khoản demo; chế độ demo tắt → Map rỗng, không chạy câu nào.
export const loadDemoViewers = async (
  viewerIds: readonly number[],
  demoEmails: readonly string[] = env.DEMO_READONLY_EMAILS,
  seedEmails: readonly string[] = SEED_ACCOUNT_EMAILS,
  db: Pick<PrismaClient, "user"> = prisma,
): Promise<ReadonlyMap<number, DemoViewer>> => {
  const result = new Map<number, DemoViewer>();
  const demo = emailSet(demoEmails);
  if (demo.size === 0 || viewerIds.length === 0) return result;
  const seed = emailSet(seedEmails);
  const users = await db.user.findMany({
    where: { OR: [{ id: { in: [...viewerIds] } }, { email: { in: [...seed] } }] },
    select: { id: true, email: true, role: true },
  });
  const seedUserIds = new Set(
    users.filter((u) => seed.has(u.email.toLowerCase())).map((u) => u.id),
  );
  const wanted = new Set(viewerIds);
  for (const u of users) {
    if (wanted.has(u.id) && isDemoAccount(u, demo, seed)) {
      result.set(u.id, { isDemo: true, seedUserIds });
    }
  }
  return result;
};

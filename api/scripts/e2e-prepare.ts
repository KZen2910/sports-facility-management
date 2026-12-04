// Chuẩn bị database cho test E2E (Playwright, web/e2e): áp migration, seed dữ liệu mẫu, rồi tạo thêm
// đơn dành riêng cho test check-in. Chạy bởi `npm run e2e:serve` ngay trước khi API khởi động
// (web/playwright.config.ts). Chạy tay: cd api && DATABASE_URL=mysql://.../xxx_e2e npm run e2e:prepare
//
// AN TOÀN: seed XOÁ và tạo lại đơn của tài khoản demo, nên script từ chối chạy khi tên database
// không kết thúc bằng "_e2e" (cùng ý tưởng assertTestDatabaseUrl của test tích hợp).
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { MINUTE_MS } from "../src/utils/time";

const E2E_CHECKIN_CUSTOMER = {
  email: "khach-e2e@demo.local",
  name: "Khách Kiểm Thử E2E",
} as const;

const databaseName = (url: string | undefined): string => {
  if (!url) return "";
  try {
    return new URL(url).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
};

const assertE2eDatabase = (url: string | undefined): void => {
  const name = databaseName(url);
  if (!name.endsWith("_e2e")) {
    throw new Error(
      `Database cho test E2E phải có tên kết thúc bằng "_e2e" (đang là "${name || "không có"}"). ` +
        "Đặt DATABASE_URL (hoặc E2E_DATABASE_URL khi chạy `npm run e2e` ở web) trỏ tới database riêng.",
    );
  }
};

const main = async (): Promise<void> => {
  assertE2eDatabase(process.env["DATABASE_URL"]);

  // Seed từ chối NODE_ENV=production (mật khẩu demo công khai); database này chỉ để test nên chạy
  // lệnh con với NODE_ENV=test (seedPolicy cho phép, không in mật khẩu).
  const childEnv = { ...process.env, NODE_ENV: "test" };
  console.log("[e2e] Áp migration…");
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: childEnv });
  console.log("[e2e] Seed dữ liệu mẫu…");
  execSync("npx prisma db seed", { stdio: "inherit", env: childEnv });

  // Nạp prisma SAU khi đã kiểm tên database (lib/prisma đọc DATABASE_URL khi import)
  const { prisma } = await import("../src/lib/prisma.js");
  try {
    await seedCheckInBooking(prisma);
  } finally {
    await prisma.$disconnect();
  }
};

type Db = typeof import("../src/lib/prisma.js").prisma;

// Đơn dành cho test check-in của nhân viên: seed demo chỉ có đơn nằm trong cửa sổ check-in khi chạy
// đúng khung 08:00–19:00 giờ VN, còn test E2E phải chạy được lúc nào cũng được (CI chạy ban đêm).
// Nên tạo thẳng trong DB (bỏ qua giờ mở cửa) một đơn CONFIRMED đang diễn ra (bắt đầu 5 phút trước, dài
// 60 phút) ở cụm nhân viên demo phụ trách, của một khách riêng có tên dễ tìm. Không đụng dữ liệu demo.
const seedCheckInBooking = async (prisma: Db): Promise<void> => {
  const venue = await prisma.venue.findFirstOrThrow({ where: { slug: "clb-pickleball-sao-mai" } });
  const courts = await prisma.court.findMany({
    where: { venueId: venue.id, isActive: true },
    orderBy: { id: "asc" },
  });

  const passwordHash = await bcrypt.hash(randomBytes(24).toString("hex"), 10);
  const customer = await prisma.user.upsert({
    where: { email: E2E_CHECKIN_CUSTOMER.email },
    update: { name: E2E_CHECKIN_CUSTOMER.name, isActive: true },
    create: {
      email: E2E_CHECKIN_CUSTOMER.email,
      name: E2E_CHECKIN_CUSTOMER.name,
      passwordHash,
      role: Role.CUSTOMER,
    },
  });
  await prisma.booking.deleteMany({ where: { userId: customer.id } });

  const startAt = new Date(Date.now() - 5 * MINUTE_MS);
  const endAt = new Date(startAt.getTime() + 60 * MINUTE_MS);
  for (const court of courts) {
    const clash = await prisma.booking.count({
      where: {
        courtId: court.id,
        status: { not: BookingStatus.CANCELLED },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
    });
    if (clash > 0) continue;
    await prisma.booking.create({
      data: {
        userId: customer.id,
        courtId: court.id,
        startAt,
        endAt,
        totalPrice: 100000,
        status: BookingStatus.CONFIRMED,
      },
    });
    console.log(`[e2e] Đã tạo đơn check-in trên "${court.name}"`);
    return;
  }
  // Buổi tối (17:00–21:00 giờ VN) seed rải đơn mẫu trang tổng quan dày đặc nên mọi sân Sao Mai có thể
  // đều bận → trước đây E2E chạy vào giờ này luôn lỗi. Database chắc chắn là *_e2e (kiểm ở đầu
  // script), nên giải phóng sân đầu tiên bằng cách huỷ các đơn đè lên khung check-in rồi tạo đơn.
  const court = courts[0];
  if (!court) throw new Error("Sao Mai không có sân đang hoạt động để tạo đơn check-in cho E2E");
  const freed = await prisma.booking.updateMany({
    where: {
      courtId: court.id,
      status: { not: BookingStatus.CANCELLED },
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
    data: { status: BookingStatus.CANCELLED, cancelledAt: new Date() },
  });
  await prisma.booking.create({
    data: {
      userId: customer.id,
      courtId: court.id,
      startAt,
      endAt,
      totalPrice: 100000,
      status: BookingStatus.CONFIRMED,
    },
  });
  console.log(`[e2e] Đã huỷ ${freed.count} đơn đè giờ và tạo đơn check-in trên "${court.name}"`);
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

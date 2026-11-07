// Dữ liệu mẫu cho dev và demo. Chạy: cd api && npm run db:seed
// Chạy lại nhiều lần vẫn an toàn (upsert theo khoá duy nhất, không tạo trùng).
import bcrypt from "bcryptjs";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, Role, TaskStatus } from "../src/generated/prisma/enums";
// Dùng chung PrismaClient (đã cấu hình driver adapter) với ứng dụng
import { prisma } from "../src/lib/prisma";
import { seedPolicy } from "./seedPolicy";

// Mật khẩu chung của tài khoản demo. CHỈ dùng cho dev / demo, không dùng ở môi trường thật.
const DEMO_PASSWORD = "Demo@12345";

const vnd = (amount: number) => new Prisma.Decimal(amount);

// Giờ Việt Nam (UTC+7) → Date UTC. dayOffset tính từ hôm nay theo lịch Việt Nam.
const vnTime = (dayOffset: number, hour: number, minute = 0): Date => {
  const vnNow = new Date(Date.now() + 7 * 60 * 60_000);
  return new Date(
    Date.UTC(
      vnNow.getUTCFullYear(),
      vnNow.getUTCMonth(),
      vnNow.getUTCDate() + dayOffset,
      hour - 7,
      minute,
    ),
  );
};

type PriceTable = { normal: number; peak: number; weekend: number };

// Ngày thường: 06:00–17:00 giá thường, 17:00–23:00 giá cao điểm. Thứ bảy, chủ nhật: giá cuối tuần cả ngày.
const priceRulesFor = (courtId: number, p: PriceTable) => {
  const rules: Prisma.PriceRuleCreateManyInput[] = [];
  for (let day = 0; day <= 6; day++) {
    if (day === 0 || day === 6) {
      rules.push({
        courtId,
        dayOfWeek: day,
        startTime: "06:00",
        endTime: "23:00",
        pricePerHour: vnd(p.weekend),
      });
    } else {
      rules.push({
        courtId,
        dayOfWeek: day,
        startTime: "06:00",
        endTime: "17:00",
        pricePerHour: vnd(p.normal),
      });
      rules.push({
        courtId,
        dayOfWeek: day,
        startTime: "17:00",
        endTime: "23:00",
        pricePerHour: vnd(p.peak),
      });
    }
  }
  return rules;
};

type SeedCourt = {
  name: string;
  sport: "Bóng đá mini" | "Pickleball" | "Cầu lông";
  price: PriceTable;
  isActive?: boolean;
};
type SeedVenue = {
  name: string;
  slug: string;
  address: string;
  description: string;
  openTime?: string;
  closeTime?: string;
  isActive?: boolean;
  courts: SeedCourt[];
};

async function main() {
  // Kiểm tra sau khi import (lib/prisma đã nạp .env) để đọc đúng NODE_ENV
  const policy = seedPolicy(process.env);
  if (!policy.allowed) {
    console.error(policy.reason);
    process.exitCode = 1;
    return;
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Tài khoản cho 3 vai trò
  const accounts = await Promise.all(
    [
      { email: "admin@demo.local", name: "Quản lý Demo", role: Role.ADMIN },
      { email: "staff@demo.local", name: "Nhân viên Demo", role: Role.STAFF },
      {
        email: "customer@demo.local",
        name: "Khách hàng Demo",
        role: Role.CUSTOMER,
        phone: "0900000000",
      },
    ].map((u) =>
      prisma.user.upsert({
        where: { email: u.email },
        // Chạy lại seed luôn đưa mật khẩu demo về đúng giá trị trong README
        update: { name: u.name, role: u.role, passwordHash },
        create: { ...u, passwordHash },
      }),
    ),
  );

  const [admin, staff, customer] = accounts;
  if (!admin || !staff || !customer) throw new Error("Không tạo được đủ 3 tài khoản demo");

  // 2. Môn thể thao
  const sportNames = ["Bóng đá mini", "Pickleball", "Cầu lông"] as const;
  const sports = Object.fromEntries(
    await Promise.all(
      sportNames.map(async (name) => [
        name,
        await prisma.sport.upsert({
          where: { name },
          update: { isActive: true },
          create: { name, isActive: true },
        }),
      ]),
    ),
  ) as Record<(typeof sportNames)[number], { id: number }>;

  // 3. Cụm sân, sân con, bảng giá (tên và địa chỉ là dữ liệu giả)
  const venues: SeedVenue[] = [
    {
      name: "Sân thể thao Ánh Dương",
      slug: "san-the-thao-anh-duong",
      address: "Số 1 Đường Mẫu, Phường Demo",
      description: "Cụm sân bóng đá mini và cầu lông, có bãi giữ xe và căn tin.",
      courts: [
        {
          name: "Sân bóng 1",
          sport: "Bóng đá mini",
          price: { normal: 300_000, peak: 450_000, weekend: 500_000 },
        },
        {
          name: "Sân bóng 2",
          sport: "Bóng đá mini",
          price: { normal: 300_000, peak: 450_000, weekend: 500_000 },
        },
        {
          name: "Sân cầu lông 1",
          sport: "Cầu lông",
          price: { normal: 80_000, peak: 120_000, weekend: 120_000 },
        },
        // Sân con ngừng hoạt động: demo trạng thái trong /admin/venues
        {
          name: "Sân cầu lông 2",
          sport: "Cầu lông",
          price: { normal: 80_000, peak: 120_000, weekend: 120_000 },
          isActive: false,
        },
      ],
    },
    {
      name: "CLB Pickleball Sao Mai",
      slug: "clb-pickleball-sao-mai",
      address: "Số 2 Đường Mẫu, Phường Demo",
      description: "3 sân pickleball trong nhà, cho thuê vợt và bóng.",
      courts: [
        {
          name: "Sân 1",
          sport: "Pickleball",
          price: { normal: 120_000, peak: 180_000, weekend: 180_000 },
        },
        {
          name: "Sân 2",
          sport: "Pickleball",
          price: { normal: 120_000, peak: 180_000, weekend: 180_000 },
        },
        {
          name: "Sân 3",
          sport: "Pickleball",
          price: { normal: 120_000, peak: 180_000, weekend: 180_000 },
        },
      ],
    },
    // Cụm ngừng hoạt động, mở tới nửa đêm (24:00, ADR-0004): demo bộ lọc trạng thái
    {
      name: "Sân bóng Hoàng Hôn",
      slug: "san-bong-hoang-hon",
      address: "Số 3 Đường Mẫu, Phường Demo",
      description: "Cụm sân bóng đá mini đang tạm ngừng hoạt động để sửa chữa.",
      openTime: "05:30",
      closeTime: "24:00",
      isActive: false,
      courts: [
        {
          name: "Sân bóng 1",
          sport: "Bóng đá mini",
          price: { normal: 300_000, peak: 450_000, weekend: 500_000 },
        },
      ],
    },
  ];

  const courtIds: Record<string, number> = {};
  for (const v of venues) {
    // Ghi rõ giờ và trạng thái ở cả update và create: chạy lại seed đưa về trạng thái chuẩn
    const venueData = {
      name: v.name,
      address: v.address,
      description: v.description,
      openTime: v.openTime ?? "06:00",
      closeTime: v.closeTime ?? "23:00",
      isActive: v.isActive ?? true,
    };
    const venue = await prisma.venue.upsert({
      where: { slug: v.slug },
      update: venueData,
      create: { ...venueData, slug: v.slug },
    });

    for (const c of v.courts) {
      const court = await prisma.court.upsert({
        where: { venueId_name: { venueId: venue.id, name: c.name } },
        update: { sportId: sports[c.sport].id, isActive: c.isActive ?? true },
        create: {
          name: c.name,
          venueId: venue.id,
          sportId: sports[c.sport].id,
          isActive: c.isActive ?? true,
        },
      });
      courtIds[`${v.slug}/${c.name}`] = court.id;

      // Làm mới bảng giá của sân để luôn khớp với file seed
      await prisma.priceRule.deleteMany({ where: { courtId: court.id } });
      await prisma.priceRule.createMany({ data: priceRulesFor(court.id, c.price) });
    }

    await prisma.staffVenue.upsert({
      where: { userId_venueId: { userId: staff.id, venueId: venue.id } },
      update: {},
      create: { userId: staff.id, venueId: venue.id },
    });
  }

  // 4. Vài đơn đặt sân mẫu cho khách demo (chỉ tạo khi khách chưa có đơn nào)
  const existingBookings = await prisma.booking.count({ where: { userId: customer.id } });
  if (existingBookings === 0) {
    const pickleball1 = courtIds["clb-pickleball-sao-mai/Sân 1"]!;
    const football1 = courtIds["san-the-thao-anh-duong/Sân bóng 1"]!;
    // Thứ trong tuần theo giờ Việt Nam, để giá mẫu khớp bảng giá (cuối tuần khác ngày thường)
    const isWeekend = (d: Date) =>
      [0, 6].includes(new Date(d.getTime() + 7 * 60 * 60_000).getUTCDay());
    const footballStart = vnTime(3, 19);
    await prisma.booking.createMany({
      data: [
        // Ngày mai 18:00–19:30, giá theo bảng giá hiện hành (ngày thường cao điểm 180.000 ₫/giờ)
        {
          userId: customer.id,
          courtId: pickleball1,
          startAt: vnTime(1, 18),
          endAt: vnTime(1, 19, 30),
          totalPrice: vnd(270_000),
          status: BookingStatus.CONFIRMED,
        },
        // 3 ngày nữa 19:00–20:00 (cao điểm ngày thường 450.000 ₫, cuối tuần 500.000 ₫)
        {
          userId: customer.id,
          courtId: football1,
          startAt: footballStart,
          endAt: vnTime(3, 20),
          totalPrice: vnd(isWeekend(footballStart) ? 500_000 : 450_000),
          status: BookingStatus.PENDING,
        },
      ],
    });
  }

  // 5. Công việc mẫu trên bảng Kanban
  const existingTasks = await prisma.task.count({ where: { createdById: admin.id } });
  if (existingTasks === 0) {
    await prisma.task.createMany({
      data: [
        {
          title: "Thay lưới Sân bóng 2",
          status: TaskStatus.NEW,
          position: 0,
          createdById: admin.id,
        },
        {
          title: "Dọn Sân 1 sau ca tối",
          status: TaskStatus.ASSIGNED,
          position: 0,
          createdById: admin.id,
          assigneeId: staff.id,
          courtId: courtIds["clb-pickleball-sao-mai/Sân 1"],
        },
        {
          title: "Kiểm tra đèn sân cầu lông",
          status: TaskStatus.DONE,
          position: 0,
          createdById: admin.id,
          assigneeId: staff.id,
        },
      ],
    });
  }

  console.log("Đã seed dữ liệu mẫu.");
  console.log(
    policy.printPassword
      ? `Tài khoản demo (mật khẩu chung: ${DEMO_PASSWORD}):`
      : "Tài khoản demo (mật khẩu: xem README, mục Tài khoản thử):",
  );
  console.log("  admin@demo.local    – Quản lý");
  console.log("  staff@demo.local    – Nhân viên");
  console.log("  customer@demo.local – Khách hàng");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

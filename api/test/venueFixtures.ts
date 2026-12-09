import { deleteBookings } from "./bookingCleanup";
import { randomUUID } from "node:crypto";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus, Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/auth.token";
import { cleanupTestUsers, createUser, drainNotifications } from "./db";

// Dữ liệu cho test tích hợp của chức năng venues (cụm sân, sân con, môn, đặt sân).
// Quy ước (test-cases.md): cụm slug "qa-...", môn tên "QA ...". Dọn bằng cleanupVenueData().

export const uid = () => randomUUID().replace(/-/g, "").slice(0, 8);

// Cookie phiên ký trực tiếp (không đi qua /login để test nhanh). requireAuth vẫn đọc vai trò từ DB.
// `tokenVersion` mặc định 0 (user mới tạo); truyền user từ Prisma thì dùng giá trị thật (ADR-0008).
export const cookieFor = (user: { id: number; role: Role; tokenVersion?: number }) =>
  `access_token=${signAccessToken({ id: user.id, role: user.role, tokenVersion: user.tokenVersion ?? 0 })}`;

export const createUserWithCookie = async (role: Role) => {
  const user = await createUser({ role });
  return { user, cookie: cookieFor(user) };
};

export const createSport = (data: { name?: string; isActive?: boolean } = {}) =>
  prisma.sport.create({
    data: { name: data.name ?? `QA Môn ${uid()}`, isActive: data.isActive ?? true },
  });

export const createVenue = (
  data: Partial<{
    name: string;
    slug: string;
    address: string;
    openTime: string;
    closeTime: string;
    isActive: boolean;
  }> = {},
) => {
  const id = uid();
  return prisma.venue.create({
    data: {
      name: data.name ?? `QA Cụm ${id}`,
      slug: data.slug ?? `qa-${id}`,
      address: data.address ?? "Số 1 Đường Test",
      openTime: data.openTime ?? "06:00",
      closeTime: data.closeTime ?? "23:00",
      isActive: data.isActive ?? true,
    },
  });
};

// Sân con kèm bảng giá cả ngày, mọi ngày trong tuần (00:00–24:00, 100.000 ₫/giờ) để đặt được.
export const createCourt = async (
  venueId: number,
  sportId: number,
  data: { name?: string; isActive?: boolean; withPrices?: boolean } = {},
) => {
  const court = await prisma.court.create({
    data: {
      name: data.name ?? `Sân ${uid()}`,
      venueId,
      sportId,
      isActive: data.isActive ?? true,
    },
  });
  if (data.withPrices ?? true) {
    await prisma.priceRule.createMany({
      data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        courtId: court.id,
        dayOfWeek,
        startTime: "00:00",
        endTime: "24:00",
        pricePerHour: new Prisma.Decimal(100_000),
      })),
    });
  }
  return court;
};

// Giờ Việt Nam (UTC+7) → Date UTC, dayOffset tính từ hôm nay theo lịch Việt Nam.
export const vnTime = (dayOffset: number, hour: number, minute = 0): Date => {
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

// Tạo đơn thẳng bằng Prisma (không qua API) để dựng tình huống.
export const createBookingRow = (data: {
  userId: number;
  courtId: number;
  startAt: Date;
  endAt: Date;
  status?: BookingStatus;
}) =>
  prisma.booking.create({
    data: {
      ...data,
      status: data.status ?? BookingStatus.CONFIRMED,
      totalPrice: new Prisma.Decimal(100_000),
    },
  });

// Xoá dữ liệu test theo thứ tự khoá ngoại: booking → user test → giá → sân con → cụm → môn.
export const cleanupVenueData = async () => {
  const qaVenue = { slug: { startsWith: "qa-" } };
  const qaSport = { name: { startsWith: "QA " } };
  await drainNotifications(); // email TC-105: việc nền xong trước khi xoá đơn
  await deleteBookings({
    where: { OR: [{ court: { venue: qaVenue } }, { court: { sport: qaSport } }] },
  });
  await prisma.chatConversation.deleteMany({ where: { venue: qaVenue } });
  await cleanupTestUsers();
  await prisma.priceRule.deleteMany({ where: { court: { venue: qaVenue } } });
  await prisma.court.deleteMany({ where: { venue: qaVenue } });
  await prisma.staffVenue.deleteMany({ where: { venue: qaVenue } });
  await prisma.venue.deleteMany({ where: qaVenue });
  await prisma.sport.deleteMany({ where: { ...qaSport, courts: { none: {} } } });
};

import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { createCustomer } from "./bookingFixtures";
import { type MoveWorld, moveWorld } from "./moveFixtures";

// Dữ liệu dùng chung cho test thông báo trong web (notification-center). Mở rộng moveWorld:
// cụm A "Ánh Dương" (NV = Bình), cụm B "Sao Mai" (NV2 = Cường), QL / QL2 (Quản lý), KA = An, KB.
export type NotificationWorld = MoveWorld & {
  NV2: Awaited<ReturnType<typeof createCustomer>>;
};

export const notificationWorld = async (): Promise<NotificationWorld> => {
  const base = await moveWorld();
  const NV2 = await createCustomer({ role: Role.STAFF, name: "Lê Cường" });
  await prisma.staffVenue.create({ data: { userId: NV2.user.id, venueId: base.B.id } });
  return { ...base, NV2 };
};

export const inboxOf = (userId: number) =>
  prisma.notification.findMany({ where: { userId }, orderBy: { id: "asc" } });

export const countOf = (userId: number) => prisma.notification.count({ where: { userId } });

export const worldUserIds = (w: NotificationWorld): number[] => [
  w.QL.user.id,
  w.QL2.user.id,
  w.NV.user.id,
  w.NV2.user.id,
  w.KA.user.id,
  w.KB.user.id,
];

// Số dòng của mọi người trong world, theo từng người (đối chiếu "không ai nhận")
export const totalRows = (w: NotificationWorld) =>
  prisma.notification.count({ where: { userId: { in: worldUserIds(w) } } });

export const wipeNotifications = (w: NotificationWorld) =>
  prisma.notification.deleteMany({ where: { userId: { in: worldUserIds(w) } } });

// Thông báo dựng thẳng bằng Prisma (không qua sự kiện)
export const plant = (
  userId: number,
  over: Partial<{
    type: "BOOKING_CREATED" | "TASK_ASSIGNED";
    title: string;
    venueId: number | null;
    taskId: number | null;
    readAt: Date | null;
    createdAt: Date;
  }> = {},
) =>
  prisma.notification.create({
    data: {
      userId,
      type: over.type ?? "BOOKING_CREATED",
      title: over.title ?? "Đơn mới #1",
      body: "Nội dung",
      href: "/staff",
      ref: "booking:1",
      venueId: over.venueId ?? null,
      taskId: over.taskId ?? null,
      readAt: over.readAt ?? null,
      ...(over.createdAt ? { createdAt: over.createdAt } : {}),
    },
  });

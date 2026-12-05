import type { PrismaClient } from "../generated/prisma/client";
import { prisma } from "./prisma";

// Tên hiển thị của tài khoản theo id (người check-in, người huỷ hộ): MỘT câu IN, chỉ chạy khi có id.
// Id mồ côi (tài khoản đã xoá; cột checked_in_by_id / cancelled_by_id không khoá ngoại) không có
// trong Map – nơi gọi tự trả null (staff-schedule, admin-bookings BR-08). Chỉ đọc `name`, không đọc
// email / số điện thoại. Dùng chung cho module staff và admin-bookings.
// `db`: prisma thường hoặc client transaction (file xuất Excel đọc cùng snapshot).
export const loadUserNames = async (
  ids: readonly number[],
  db: Pick<PrismaClient, "user"> = prisma,
): Promise<Map<number, string>> => {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const users = await db.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(users.map((u) => [u.id, u.name]));
};

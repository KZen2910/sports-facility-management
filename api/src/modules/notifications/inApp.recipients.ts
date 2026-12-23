import { Prisma } from "../../generated/prisma/client";
import type { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";

// Người nhận thông báo trong web của một sự kiện đơn (design 2.6): MỘT câu đọc thường, không khoá, chạy
// SAU commit của thao tác gốc. Tham số đều bind (không nối chuỗi).
//   - Quản lý đang hoạt động: nhận mọi cụm (Q9)
//   - Nhân viên đang hoạt động thuộc (ít nhất) một cụm trong `venueIds`
//   - Khách `customerId` (chỉ khi sự kiện báo khách) nếu còn hoạt động
//   - bỏ `actorIds` (người gây ra) và mọi tài khoản ngừng hoạt động (BR-02)

export type Recipient = {
  userId: number;
  role: Role;
  // token_version lúc đọc: chỉ đẩy SSE tới luồng cùng phiên bản (ADR-0017)
  tokenVersion: number;
  // Cụm nhỏ nhất của Nhân viên nằm trong `venueIds`; null với Quản lý và Khách
  scopeVenueId: number | null;
};

type Row = {
  id: number;
  role: Role;
  tokenVersion: number;
  scopeVenueId: number | null;
};

// `NOT IN ()` / `IN ()` rỗng không hợp lệ: dùng mã 0 (không có dòng nào mang id 0)
const idList = (ids: readonly number[]): Prisma.Sql => Prisma.join(ids.length > 0 ? ids : [0]);

export const findRecipients = async (input: {
  venueIds: readonly number[];
  actorIds: readonly number[];
  customerId: number | null;
}): Promise<Recipient[]> => {
  const venues = idList(input.venueIds);
  const customerCondition =
    input.customerId === null ? Prisma.empty : Prisma.sql`OR u.id = ${input.customerId}`;
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT u.id AS id, u.role AS role, u.token_version AS tokenVersion,
           (SELECT MIN(sv.venue_id) FROM staff_venues sv
             WHERE sv.user_id = u.id AND sv.venue_id IN (${venues})) AS scopeVenueId
    FROM users u
    WHERE u.is_active = 1 AND u.id NOT IN (${idList(input.actorIds)})
      AND ( u.role = 'ADMIN'
         OR (u.role = 'STAFF' AND EXISTS (SELECT 1 FROM staff_venues sv
               WHERE sv.user_id = u.id AND sv.venue_id IN (${venues})))
         ${customerCondition} )`;
  return rows.map((r) => ({
    userId: Number(r.id),
    role: r.role,
    tokenVersion: Number(r.tokenVersion),
    scopeVenueId: r.role === "STAFF" && r.scopeVenueId !== null ? Number(r.scopeVenueId) : null,
  }));
};

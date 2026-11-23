import type { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";

// Phạm vi cụm sân theo vai trò (design staff-schedule 2.3–2.5, ADR-0011). Đọc DB MỖI request, không
// cache: Quản lý gỡ nhân viên khỏi cụm có hiệu lực ngay ở request kế tiếp (AC-02.5).
//   ADMIN → mọi cụm (không điều kiện, không JOIN staff_venues) [Q11]
//   còn lại (STAFF) → chỉ cụm có dòng staff_venues (user_id, venue_id). Vai trò khác đã bị
//   requireRole chặn; mặc định về nhánh hẹp nhất để không bao giờ mở rộng quyền do nhầm.

export type StaffActor = { userId: number; role: Role };

export const venueScopeWhere = (actor: StaffActor): Prisma.VenueWhereInput =>
  actor.role === Role.ADMIN ? {} : { staff: { some: { userId: actor.userId } } };

// Điều kiện quyền cho câu ĐỌC trước check-in (design 2.4 bước 1). Không bao giờ đưa vào câu UPDATE.
export const bookingScopeWhere = (actor: StaffActor): Prisma.BookingWhereInput =>
  actor.role === Role.ADMIN ? {} : { court: { venue: venueScopeWhere(actor) } };

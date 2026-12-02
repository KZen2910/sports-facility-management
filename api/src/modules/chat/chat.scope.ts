import type { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import type { DemoViewer } from "../../lib/demoViewer";
import { hhmmToMinutes, toVietnamParts } from "../../utils/time";
import { venueScopeWhere } from "../staff/staff.scope";

// Phạm vi cuộc chat theo vai trò (design live-chat 2.2, ADR-0011). Đọc DB MỖI request, không cache.
//   CUSTOMER → customer_id = userId
//   STAFF    → cụm có dòng staff_venues của mình (venueScopeWhere)
//   ADMIN    → mọi cuộc
// Người xem là tài khoản demo (TQ-1, BR-17) chỉ thấy cuộc của khách seed: bản demo công khai dùng
// chung tài khoản Nhân viên / Quản lý, không được lộ tin của khách thật.
// Ngoài phạm vi → nơi gọi trả 404 CHAT_NOT_FOUND (cùng body với "không tồn tại").

export type ChatActor = { userId: number; role: Role };

export const isStaffRole = (role: Role): boolean => role === Role.STAFF || role === Role.ADMIN;

export const conversationScopeWhere = (
  actor: ChatActor,
  demo: DemoViewer,
): Prisma.ChatConversationWhereInput => {
  if (actor.role === Role.CUSTOMER) return { customerId: actor.userId };
  const demoWhere: Prisma.ChatConversationWhereInput = demo.isDemo
    ? { customerId: { in: [...demo.seedUserIds] } }
    : {};
  if (actor.role === Role.ADMIN) return demoWhere;
  return { ...demoWhere, venue: venueScopeWhere(actor) };
};

// Giờ trực = giờ mở cửa của cụm, khoảng nửa mở [open, close) theo giờ Việt Nam (BR-05): đúng giờ
// mở là trong giờ, đúng giờ đóng là ngoài giờ; "24:00" là mốc cuối ngày (ADR-0004). Tính theo giờ
// máy chủ, không theo đồng hồ máy khách và không phụ thuộc múi giờ của máy chạy.
export const isOnDuty = (
  venue: { openTime: string; closeTime: string },
  now: Date = new Date(),
): boolean => {
  const { minuteOfDay } = toVietnamParts(now);
  return (
    minuteOfDay >= hhmmToMinutes(venue.openTime) && minuteOfDay < hhmmToMinutes(venue.closeTime)
  );
};

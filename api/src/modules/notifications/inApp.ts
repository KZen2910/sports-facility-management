import type { NotificationType } from "../../generated/prisma/enums";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { type EmailKind, type NotificationEvent, refOf } from "./events";
import { buildEventContent, type Audience } from "./inApp.content";
import { findRecipients } from "./inApp.recipients";
import type { EventContext } from "./inApp.types";
import { toNotificationDto } from "./notifications.view";
import type { EmailData } from "./templates/types";

// Tạo thông báo trong web cho sự kiện đơn (design 2.6, ADR-0042). Chạy trong dispatcher SAU bước quyết
// định chung với email (event.load.ts), nên đã hoàn tác / bị thay thế thì không đến đây. Không nằm trong
// transaction đặt / huỷ nào: ghi một transaction ngắn chỉ gồm `notifications`.

// Bảng có kiểu: mỗi sự kiện email phải chọn rõ có kênh trong web hay không (null = không).
//   toCustomer: sự kiện báo cả khách chủ đơn (khách còn hoạt động và không phải người gây ra)
export type InAppSpec = { toCustomer: boolean };

export const IN_APP_OF: { [K in EmailKind]: InAppSpec | null } = {
  BOOKING_CONFIRMED: { toCustomer: false },
  SERIES_CONFIRMED: { toCustomer: false },
  BOOKING_CANCELLED_BY_CUSTOMER: { toCustomer: false },
  SERIES_CANCELLED_BY_CUSTOMER: { toCustomer: false },
  BOOKING_CANCELLED_BY_ADMIN: { toCustomer: true },
  SERIES_CANCELLED_BY_ADMIN: { toCustomer: true },
  // Khách đã bị ngừng nên không nhận (TQ-6)
  CUSTOMER_BOOKINGS_CANCELLED: { toCustomer: false },
  BOOKING_RESCHEDULED: { toCustomer: true },
  PASSWORD_RESET_CODE: null,
  PASSWORD_CHANGED: null,
};

// Log một dòng, KHÔNG có tên, nội dung, email (design 2.6 bước 4)
const logInApp = (
  kind: EmailKind,
  ref: string,
  result: "created" | "failed",
  extra: string,
): void => {
  const line = `[inapp] kind=${kind} ref=${ref} result=${result} ${extra}`;
  if (result === "failed") logger.warn(line);
  else logger.info(line);
};

type Row = {
  userId: number;
  tokenVersion: number;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  venueId: number | null;
};

// Lý do huỷ do Quản lý nhập có thể chứa thông tin riêng: người nhận là tài khoản demo (Quản lý / Nhân
// viên) chỉ thấy lý do khi người huỷ là tài khoản seed. Chủ đơn luôn thấy. Chế độ demo tắt: 0 câu SQL.
const showReasonTo = async (
  userId: number,
  audience: Audience,
  context: EventContext,
): Promise<boolean> => {
  if (audience === "CUSTOMER") return true;
  const viewer = await loadDemoViewer(userId);
  if (!viewer.isDemo) return true;
  const actor = context.actorIds[0];
  return actor !== undefined && viewer.seedUserIds.has(actor);
};

// Huỷ hàng loạt: số đơn của MỖI Nhân viên = tổng đơn ở các cụm họ làm trong số cụm có đơn bị huỷ
// (không lộ số đơn cụm khác, TQ-6). Một người thuộc 2 cụm vẫn chỉ nhận 1 dòng.
const staffCounts = async (
  staffIds: readonly number[],
  context: EventContext,
): Promise<Map<number, number>> => {
  const result = new Map<number, number>();
  if (staffIds.length === 0) return result;
  const links = await prisma.staffVenue.findMany({
    where: { userId: { in: [...staffIds] }, venueId: { in: context.venueIds } },
    select: { userId: true, venueId: true },
  });
  const perVenue = new Map(context.venueCounts.map((v) => [v.venueId, v.count]));
  for (const link of links) {
    result.set(link.userId, (result.get(link.userId) ?? 0) + (perVenue.get(link.venueId) ?? 0));
  }
  return result;
};

// Tạo thông báo cho sự kiện; trả số dòng đã ghi. Ném lỗi khi đọc / ghi DB hỏng (dispatcher bắt và log).
export const createInApp = async (
  event: NotificationEvent,
  email: EmailData,
  context: EventContext,
): Promise<number> => {
  const spec = IN_APP_OF[event.kind];
  if (!spec) return 0;
  const ref = refOf(event);
  const customerId = spec.toCustomer && context.customer?.isActive ? context.customer.id : null;
  const recipients = await findRecipients({
    venueIds: context.venueIds,
    actorIds: context.actorIds,
    customerId,
  });
  const bulk = event.kind === "CUSTOMER_BOOKINGS_CANCELLED";
  const perStaff = bulk
    ? await staffCounts(
        recipients.filter((r) => r.role === "STAFF").map((r) => r.userId),
        context,
      )
    : new Map<number, number>();

  const rows: Row[] = [];
  for (const r of recipients) {
    const audience: Audience = r.userId === customerId ? "CUSTOMER" : r.role;
    const count = bulk
      ? audience === "STAFF"
        ? (perStaff.get(r.userId) ?? 0)
        : context.count
      : undefined;
    const showReason = await showReasonTo(r.userId, audience, context);
    const content = buildEventContent({
      email,
      context,
      audience,
      showReason,
      ...(count === undefined ? {} : { count }),
    });
    if (!content) continue;
    rows.push({
      userId: r.userId,
      tokenVersion: r.tokenVersion,
      type: content.type,
      title: content.title,
      body: content.body,
      href: content.href,
      venueId: r.scopeVenueId,
    });
  }
  if (rows.length === 0) {
    logInApp(event.kind, ref, "created", "count=0");
    return 0;
  }

  // Transaction ngắn, CHỈ gồm notifications, sau commit của thao tác gốc (ADR-0012)
  const created = await prisma.$transaction(
    rows.map((row) =>
      prisma.notification.create({
        data: {
          userId: row.userId,
          type: row.type,
          title: row.title,
          body: row.body,
          href: row.href,
          ref,
          venueId: row.venueId,
        },
      }),
    ),
  );

  // Đẩy SSE sau commit, chỉ tới luồng cùng token_version (phiên cũ sau khi đổi mật khẩu không nhận).
  // Không có `id` SSE để không lẫn với Last-Event-ID của tin chat.
  const versionOf = new Map(rows.map((r) => [r.userId, r.tokenVersion]));
  for (const row of created) {
    const dto = toNotificationDto(row);
    for (const client of hub.clientsOf(row.userId)) {
      if (client.tokenVersion === versionOf.get(row.userId)) {
        hub.sendTo(client, { event: "notification", data: dto });
      }
    }
  }
  logInApp(event.kind, ref, "created", `count=${created.length}`);
  return created.length;
};

export const logInAppFailure = (kind: EmailKind, ref: string): void =>
  logInApp(kind, ref, "failed", "count=0");

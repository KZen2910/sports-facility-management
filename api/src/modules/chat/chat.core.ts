import { Prisma } from "../../generated/prisma/client";
import type { ChatConversation, ChatMessage } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import type { ChatCloseReason, ChatStatus } from "../../generated/prisma/enums";
import { NOT_DEMO, type DemoViewer } from "../../lib/demoViewer";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { rawUtcDate } from "../../lib/rawSql";
import { withDeadlockRetry } from "../../lib/transaction";
import { CHAT_INACTIVE_HOURS, HOUR_MS } from "./chat.config";
import { chatNotFound } from "./chat.errors";
import { type ConvRef, publishChat } from "./chat.events";
import { type ChatActor, conversationScopeWhere } from "./chat.scope";
import { toMessageDto } from "./chat.view";

// Phần dùng chung của service và job dọn dẹp: khoá dòng cuộc, đóng cuộc, phát sự kiện sau commit.

type Tx = Prisma.TransactionClient;

export const venueSelect = {
  id: true,
  name: true,
  slug: true,
  openTime: true,
  closeTime: true,
  isActive: true,
} as const;

export type VenueRow = Prisma.VenueGetPayload<{ select: typeof venueSelect }>;
export type ConversationWithVenue = ChatConversation & { venue: VenueRow };

export const isCustomer = (actor: ChatActor): boolean => actor.role === Role.CUSTOMER;

export const viewerOf = (actor: ChatActor): Promise<DemoViewer> =>
  isCustomer(actor) ? Promise.resolve(NOT_DEMO) : loadDemoViewer(actor.userId);

// Cuộc trong phạm vi của người gọi; không có → 404 (cùng body với "không tồn tại")
export const loadScoped = async (
  actor: ChatActor,
  id: number,
  viewer?: DemoViewer,
): Promise<{ conv: ConversationWithVenue; viewer: DemoViewer }> => {
  const v = viewer ?? (await viewerOf(actor));
  const conv = await prisma.chatConversation.findFirst({
    where: { id, ...conversationScopeWhere(actor, v) },
    include: { venue: { select: venueSelect } },
  });
  if (!conv) throw chatNotFound();
  return { conv, viewer: v };
};

export type LockedConversation = ConvRef & { status: ChatStatus; lastMessageAt: Date };

type LockedRaw = {
  id: number;
  customerId: number;
  venueId: number;
  status: ChatStatus;
  lastMessageAt: Date | string;
};

// BẤT BIẾN (b) của schema: mọi lệnh ghi tin / đóng cuộc bắt đầu bằng FOR UPDATE dòng cuộc. Chèn
// chat_messages xin khoá S dòng cha (khoá ngoại); chèn trước rồi UPDATE cuộc thì hai người gửi cùng
// lúc cùng giữ S rồi cùng xin X → deadlock. FOR UPDATE trước làm các lần ghi xếp hàng.
export const lockConversation = async (tx: Tx, id: number): Promise<LockedConversation | null> => {
  const rows = await tx.$queryRaw<LockedRaw[]>(Prisma.sql`
    SELECT id, customer_id AS customerId, venue_id AS venueId, status, last_message_at AS lastMessageAt
    FROM chat_conversations WHERE id = ${id} FOR UPDATE`);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    customerId: row.customerId,
    venueId: row.venueId,
    status: row.status,
    lastMessageAt: rawUtcDate(row.lastMessageAt) ?? new Date(0),
  };
};

export const refOf = (c: ConvRef): ConvRef => ({
  id: c.id,
  customerId: c.customerId,
  venueId: c.venueId,
});

export const isStale = (lastMessageAt: Date, now: Date): boolean =>
  lastMessageAt.getTime() < now.getTime() - CHAT_INACTIVE_HOURS * HOUR_MS;

// ----- Đóng cuộc -----

export type CloseSpec = {
  reason: ChatCloseReason;
  // Mã ghi vào tin SYSTEM: CLOSED_BY_CUSTOMER, CLOSED_BY_STAFF, CLOSED_INACTIVE, CUSTOMER_DEACTIVATED
  systemCode: string;
  closedById: number | null;
  // Mốc thời gian: test truyền vào; thật thì để trống để đọc đồng hồ SAU khi đã khoá dòng cuộc
  // (created_at / closed_at tăng theo thứ tự khoá, cùng thứ tự id – review code 2.2)
  now?: Date;
  // Điều kiện kiểm LẠI sau khi đã khoá dòng (job: còn quá 24 giờ không, khách còn bị ngừng không)
  guard?: (locked: LockedConversation, at: Date) => boolean;
};

export type CloseResult =
  | { kind: "closed"; conv: ConvRef; message: ChatMessage }
  | { kind: "not-open" }
  | { kind: "skipped" }
  | { kind: "missing" };

// Đóng cuộc trong transaction ĐÃ có: một câu UPDATE đóng (open_customer_id = NULL cho khách mở cuộc
// mới ngay) + tin SYSTEM. Không đổi last_message_at (chỉ tin chữ làm mới đồng hồ 24 giờ).
export const closeInTx = async (
  tx: Tx,
  locked: LockedConversation,
  spec: CloseSpec,
): Promise<CloseResult> => {
  if (locked.status !== "OPEN") return { kind: "not-open" };
  const at = spec.now ?? new Date();
  if (spec.guard && !spec.guard(locked, at)) return { kind: "skipped" };
  const message = await tx.chatMessage.create({
    data: {
      conversationId: locked.id,
      senderId: null,
      senderRole: "SYSTEM",
      kind: "SYSTEM",
      body: spec.systemCode,
      createdAt: at,
    },
  });
  const { count } = await tx.chatConversation.updateMany({
    where: { id: locked.id, status: "OPEN" },
    data: {
      status: "CLOSED",
      openCustomerId: null,
      closedAt: at,
      closeReason: spec.reason,
      closedById: spec.closedById,
      lastMessageId: message.id,
    },
  });
  if (count !== 1) throw new Error("chat: đóng cuộc không đổi dòng nào sau khi đã khoá");
  return { kind: "closed", conv: refOf(locked), message };
};

// Sau commit: tin SYSTEM + sự kiện "đã kết thúc" (design 2.4). KHÔNG gọi trong transaction.
export const publishClosed = (
  result: Extract<CloseResult, { kind: "closed" }>,
  reason: ChatCloseReason,
): void => {
  publishChat({
    type: "message",
    conv: result.conv,
    message: toMessageDto(result.message, new Map(), "staff"),
  });
  publishChat({
    type: "conversation",
    conv: result.conv,
    action: "closed",
    status: "CLOSED",
    closeReason: reason,
  });
};

// Đóng một cuộc ở transaction riêng rồi phát sự kiện. Dùng cho đóng lười, job, ngừng khách.
export const closeAndPublish = async (id: number, spec: CloseSpec): Promise<CloseResult> => {
  const result = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const locked = await lockConversation(tx, id);
        if (!locked) return { kind: "missing" } as const;
        return closeInTx(tx, locked, spec);
      }, LOCKING_TX_OPTIONS),
    { label: "chat.close" },
  );
  if (result.kind === "closed") publishClosed(result, spec.reason);
  return result;
};

// 24 giờ không có tin chữ mới (BR-06): đóng lười khi có người chạm vào cuộc, không chờ job
export const closeInactive = (id: number, now?: Date): Promise<CloseResult> =>
  closeAndPublish(id, {
    reason: "INACTIVE",
    systemCode: "CLOSED_INACTIVE",
    closedById: null,
    now,
    guard: (locked, at) => isStale(locked.lastMessageAt, at),
  });

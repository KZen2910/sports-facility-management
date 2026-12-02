import type { ChatMessage, Prisma } from "../../generated/prisma/client";
import type { Role } from "../../generated/prisma/enums";
import { badRequest } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isUniqueViolation } from "../../lib/prismaErrors";
import { withDeadlockRetry } from "../../lib/transaction";
import { loadUserNames } from "../../lib/userNames";
import { CHAT_TYPING_THROTTLE_MS } from "./chat.config";
import {
  type CloseResult,
  closeInTx,
  isCustomer,
  isStale,
  loadScoped,
  lockConversation,
  publishClosed,
  refOf,
} from "./chat.core";
import { chatClosed, chatNotFound } from "./chat.errors";
import { publishChat } from "./chat.events";
import type { SendMessageInput } from "./chat.schema";
import type { ChatActor } from "./chat.scope";
import { audienceOf, loadFresh } from "./chat.service";
import { type MessageDto, toMessageDto } from "./chat.view";

// Ghi tin, mốc đã đọc, "đang gõ" (design live-chat 2.5). Mọi lệnh ghi tin bắt đầu bằng FOR UPDATE
// dòng cuộc (bất biến (b) của schema).

// Tên unique index (migration live_chat): phân biệt "mã tin đã dùng" với các unique khác
export const CLIENT_MSG_INDEX = "chat_messages_sender_id_client_msg_id_key";
export const clientMsgIdUsed = () => badRequest("Mã tin nhắn đã được dùng");

// Vai trò lúc gửi của người gửi (STAFF / ADMIN / CUSTOMER)
const SENDER_ROLE: Record<Role, "CUSTOMER" | "STAFF" | "ADMIN"> = {
  CUSTOMER: "CUSTOMER",
  STAFF: "STAFF",
  ADMIN: "ADMIN",
};

type MessageRow = ChatMessage;
type Tx = Prisma.TransactionClient;

type SendOutcome =
  | { kind: "sent"; row: MessageRow; conv: ReturnType<typeof refOf> }
  | { kind: "duplicate"; row: MessageRow }
  | { kind: "closed" }
  | { kind: "inactive"; closed: Extract<CloseResult, { kind: "closed" }> }
  | { kind: "missing" };

// Một lần gửi tin trong transaction: khoá dòng cuộc → kiểm lại quyền STAFF (T-6) → idempotent →
// trạng thái / 24 giờ → chèn tin + cập nhật cuộc. created_at đọc SAU khi khoá (trừ khi test truyền
// `now`): các lần gửi vào cùng cuộc xếp hàng ở khoá nên id và created_at cùng thứ tự (review 2.2).
const sendInTx = async (
  tx: Tx,
  actor: ChatActor,
  id: number,
  input: SendMessageInput,
  now: Date | undefined,
): Promise<SendOutcome> => {
  const locked = await lockConversation(tx, id);
  if (!locked) return { kind: "missing" };
  // Quyền đọc lại ở request kế tiếp (ADR-0011): nhân viên bị gỡ khỏi cụm giữa lúc đọc và lúc khoá
  // không gửi được nữa (T-6). Quản lý và khách đã được kiểm phạm vi ở loadScoped.
  if (actor.role === "STAFF") {
    const assigned = await tx.staffVenue.count({
      where: { userId: actor.userId, venueId: locked.venueId },
    });
    if (assigned === 0) return { kind: "missing" };
  }
  const dup = await tx.chatMessage.findFirst({
    where: { senderId: actor.userId, clientMsgId: input.clientMsgId },
  });
  if (dup) {
    if (dup.conversationId !== id) throw clientMsgIdUsed();
    return { kind: "duplicate", row: dup };
  }
  if (locked.status !== "OPEN") return { kind: "closed" };
  const at = now ?? new Date();
  if (isStale(locked.lastMessageAt, at)) {
    const closed = await closeInTx(tx, locked, {
      reason: "INACTIVE",
      systemCode: "CLOSED_INACTIVE",
      closedById: null,
      now: at,
    });
    return closed.kind === "closed" ? { kind: "inactive", closed } : { kind: "closed" };
  }
  const row = await tx.chatMessage.create({
    data: {
      conversationId: id,
      senderId: actor.userId,
      senderRole: SENDER_ROLE[actor.role],
      kind: "TEXT",
      body: input.text,
      clientMsgId: input.clientMsgId,
      createdAt: at,
    },
  });
  // Người gửi coi như đã đọc tới tin của chính mình
  await tx.chatConversation.update({
    where: { id },
    data: isCustomer(actor)
      ? {
          lastMessageId: row.id,
          lastMessageAt: at,
          lastCustomerMessageId: row.id,
          customerLastReadId: row.id,
        }
      : {
          lastMessageId: row.id,
          lastMessageAt: at,
          lastStaffMessageId: row.id,
          staffLastReadId: row.id,
        },
  });
  return { kind: "sent", row, conv: refOf(locked) };
};

export const sendMessage = async (
  actor: ChatActor,
  id: number,
  input: SendMessageInput,
  now?: Date,
): Promise<{ data: MessageDto; created: boolean }> => {
  await loadScoped(actor, id);
  let outcome: SendOutcome;
  try {
    outcome = await withDeadlockRetry(
      () => prisma.$transaction((tx) => sendInTx(tx, actor, id, input, now), LOCKING_TX_OPTIONS),
      { label: "chat.send" },
    );
  } catch (err) {
    // Hai request song song dùng cùng mã tin ở hai cuộc khác nhau: 400, không phải 500
    if (isUniqueViolation(err, CLIENT_MSG_INDEX)) throw clientMsgIdUsed();
    throw err;
  }

  if (outcome.kind === "missing") throw chatNotFound();
  if (outcome.kind === "inactive") {
    publishClosed(outcome.closed, "INACTIVE");
    throw chatClosed();
  }
  if (outcome.kind === "closed") throw chatClosed();

  const names = await loadUserNames([actor.userId]);
  const audience = audienceOf(actor);
  if (outcome.kind === "duplicate") {
    return { data: toMessageDto(outcome.row, names, audience), created: false };
  }
  publishChat({
    type: "message",
    conv: outcome.conv,
    message: toMessageDto(outcome.row, names, "staff"),
  });
  return { data: toMessageDto(outcome.row, names, audience), created: true };
};

// ----- POST read -----

// Mốc đọc chỉ tăng và bị chặn trên bằng last_message_id. UPDATE có điều kiện `col < target` nên
// số dòng bị đổi cho biết mốc có thật sự tăng không; chỉ khi tăng mới phát `read` (review 3.4).
export const markRead = async (actor: ChatActor, id: number, upToId: number): Promise<void> => {
  const { conv } = await loadScoped(actor, id);
  const customer = isCustomer(actor);
  const current = customer ? conv.customerLastReadId : conv.staffLastReadId;
  const target = Math.max(current, Math.min(upToId, conv.lastMessageId ?? 0));
  if (target <= current) return;
  const changed = customer
    ? await prisma.$executeRaw`UPDATE chat_conversations SET customer_last_read_id = ${target} WHERE id = ${id} AND customer_last_read_id < ${target}`
    : await prisma.$executeRaw`UPDATE chat_conversations SET staff_last_read_id = ${target} WHERE id = ${id} AND staff_last_read_id < ${target}`;
  if (changed === 0) return;
  publishChat({
    type: "read",
    conv: refOf(conv),
    side: customer ? "customer" : "staff",
    upToId: target,
  });
};

// ----- POST typing (không ghi DB) -----

const typingSeen = new Map<string, number>();
export const resetTypingThrottle = (): void => typingSeen.clear();

export const sendTyping = async (actor: ChatActor, id: number, now?: Date): Promise<void> => {
  const at = (now ?? new Date()).getTime();
  const { conv } = await loadFresh(actor, id, now);
  if (conv.status !== "OPEN") throw chatClosed();
  const key = `${id}:${actor.userId}`;
  const last = typingSeen.get(key);
  if (last !== undefined && at - last < CHAT_TYPING_THROTTLE_MS) return;
  if (typingSeen.size > 5000) {
    for (const [k, t] of typingSeen) if (at - t >= CHAT_TYPING_THROTTLE_MS) typingSeen.delete(k);
  }
  typingSeen.set(key, at);
  const names = await loadUserNames([actor.userId]);
  publishChat({
    type: "typing",
    conv: refOf(conv),
    side: isCustomer(actor) ? "customer" : "staff",
    senderId: actor.userId,
    senderName: names.get(actor.userId) ?? "Người dùng",
  });
};

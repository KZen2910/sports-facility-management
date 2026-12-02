import type { Request, Response } from "express";
import { serverBusy, unauthorized } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { loadUserNames } from "../../lib/userNames";
import { hub, type StreamClient } from "../../lib/realtime/hub";
import { MAX_INT_ID } from "../../lib/commonSchemas";
import { CHAT_CATCH_UP_LIMIT, CHAT_CATCH_UP_SKEW_MS } from "./chat.config";
import { clientKey } from "../../middlewares/rateLimit";
import { accountKey, isSharedAccount, sessionKeyOf } from "./chat.shared";
import type { StreamQuery } from "./chat.schema";
import { type ChatActor, conversationScopeWhere } from "./chat.scope";
import { viewerOf } from "./chat.core";
import { toMessageDto } from "./chat.view";

// GET /api/chat/stream – luồng SSE (design live-chat 2.3, ADR-0017). requireAuth + requireRole
// (CUSTOMER, STAFF, ADMIN) đã chạy ở router: chưa đăng nhập thì 401 JSON và KHÔNG mở luồng.

// Độ trễ ghi comment ": open" sau ready (xem cuối hàm stream): đủ để là một lần ghi tách rời
export const OPEN_FLUSH_DELAY_MS = 250;

export const STREAM_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform: Next / proxy không nén và không gom buffer
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
} as const;

// Last-Event-ID hợp lệ = số nguyên dương trong khoảng INT; còn lại coi như không có header
export const parseLastEventId = (value: string | undefined): number | null => {
  if (value === undefined || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const n = Number(value);
  return n <= MAX_INT_ID ? n : null;
};

type Resume = "ok" | "resync";

// Gửi bù tin trong phạm vi người xem có created_at >= mốc − 5 giây (phủ ca hai transaction commit
// khác thứ tự id); web khử trùng theo id. Mốc không còn hoặc quá 200 tin → "resync".
const catchUp = async (client: StreamClient, actor: ChatActor, lastId: number): Promise<Resume> => {
  const viewer = await viewerOf(actor);
  // Mốc cũng phải nằm trong phạm vi người xem (T-1): không dùng mốc để dò created_at của cuộc người khác
  const mark = await prisma.chatMessage.findFirst({
    where: { id: lastId, conversation: conversationScopeWhere(actor, viewer) },
    select: { createdAt: true },
  });
  if (!mark) return "resync";
  const rows = await prisma.chatMessage.findMany({
    where: {
      createdAt: { gte: new Date(mark.createdAt.getTime() - CHAT_CATCH_UP_SKEW_MS) },
      conversation: conversationScopeWhere(actor, viewer),
    },
    orderBy: { id: "asc" },
    take: CHAT_CATCH_UP_LIMIT + 1,
    include: { conversation: { select: { venueId: true } } },
  });
  if (rows.length > CHAT_CATCH_UP_LIMIT) return "resync";
  const names = await loadUserNames(rows.flatMap((r) => (r.senderId === null ? [] : [r.senderId])));
  const audience = actor.role === "CUSTOMER" ? "customer" : "staff";
  for (const row of rows) {
    const dto = toMessageDto(row, names, audience);
    hub.sendTo(client, {
      event: "message",
      id: row.id,
      data: { ...dto, venueId: row.conversation.venueId },
    });
  }
  return "ok";
};

const newestMessageId = async (actor: ChatActor): Promise<number | null> => {
  const viewer = await viewerOf(actor);
  const row = await prisma.chatMessage.findFirst({
    where: { conversation: conversationScopeWhere(actor, viewer) },
    orderBy: { id: "desc" },
    select: { id: true },
  });
  return row?.id ?? null;
};

export const stream = async (req: Request, res: Response): Promise<void> => {
  if (!req.user) throw unauthorized();
  const actor: ChatActor = { userId: req.user.id, role: req.user.role };
  // Tài khoản demo dùng chung: nhóm luồng gồm cả IP (TB-1). Trần luồng theo IP, theo vai trò và của
  // cả tiến trình, hoặc đang tắt: 503 JSON, EventSource thử lại theo backoff của web (TB-2).
  const shared = await isSharedAccount(req.user.id);
  const identity = {
    userId: req.user.id,
    role: req.user.role,
    tokenVersion: req.user.tokenVersion,
    groupKey: accountKey(req.user.id, shared, req),
    ipKey: clientKey(req),
    sessionKey: sessionKeyOf(req),
  };
  if (!hub.canAdmit(identity)) throw serverBusy();

  res.status(200).set(STREAM_HEADERS);
  res.flushHeaders();
  req.socket.setNoDelay(true);

  const client = hub.add(res, identity);
  // Gỡ client + xoá timer khi trình duyệt đóng / mất kết nối
  res.on("close", () => hub.remove(client));
  res.write("retry: 2000\n\n");

  let resume: Resume = "ok";
  // Header ưu tiên; header sai / thiếu thì dùng query lastEventId (client tự nối lại EventSource)
  const query = req.validated?.query as StreamQuery | undefined;
  const lastId =
    parseLastEventId(req.header("last-event-id")) ?? parseLastEventId(query?.lastEventId);
  if (lastId !== null) {
    try {
      resume = await catchUp(client, actor, lastId);
    } catch (err) {
      logger.warn(`[chat] gửi bù tin thất bại: ${err instanceof Error ? err.name : "unknown"}`);
      resume = "resync";
    }
  }
  // Mốc cho client: id tin mới nhất trong phạm vi người xem, để lần nối lại sau luôn có Last-Event-ID
  // mà không phải resync mỗi lần xoay luồng (review 3.2)
  let newest: number | null = null;
  try {
    newest = await newestMessageId(actor);
  } catch (err) {
    logger.warn(
      `[chat] đọc mốc tin mới nhất thất bại: ${err instanceof Error ? err.name : "unknown"}`,
    );
  }
  hub.sendTo(client, {
    event: "ready",
    data: { serverTime: new Date().toISOString(), resume, lastEventId: newest },
  });
  // Đo trên production 2026-12-02: rewrite của Vercel giữ phần mở đầu (tin gửi bù + ready) tới khi
  // có một lần ghi TÁCH RỜI sau đó (tin mới hoặc ping 20 giây); ghi liền ngay sau ready (cùng nhịp)
  // không đủ. Vì vậy ghi một comment sau OPEN_FLUSH_DELAY_MS để phần mở đầu được đẩy đi luôn; client
  // SSE bỏ qua dòng comment.
  const flush = setTimeout(() => {
    if (!res.writableEnded && !res.destroyed) res.write(": open\n\n");
  }, OPEN_FLUSH_DELAY_MS);
  flush.unref();
  res.on("close", () => clearTimeout(flush));
};

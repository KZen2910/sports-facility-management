import { z } from "zod";
import { pageSchema, positiveIntId } from "../../lib/commonSchemas";
import { collapseText } from "../../lib/zodText";
import { SLUG_PATTERN } from "../venues/venue.schema";
import {
  CHAT_MAX_TEXT,
  CHAT_MESSAGES_MAX_LIMIT,
  CHAT_MESSAGES_PAGE,
  CHAT_SUMMARY_ITEM_MAX,
  CHAT_SUMMARY_MAX_ITEMS,
} from "./chat.config";

// Schema Zod của chat (design live-chat 2.1). Mọi body dùng strictObject: trường lạ (customerId,
// senderRole, kind, status...) bị từ chối, không có cách giả mạo (BR-12, BR-10).

export const CHAT_MESSAGES = {
  text: `Tin nhắn cần từ 1 đến ${CHAT_MAX_TEXT} ký tự`,
  textChars: "Tin nhắn chứa ký tự không hợp lệ",
  summary: `Tóm tắt tối đa ${CHAT_SUMMARY_MAX_ITEMS} câu, mỗi câu 1 đến ${CHAT_SUMMARY_ITEM_MAX} ký tự`,
  clientMsgId: "Mã tin nhắn không hợp lệ",
  status: "Trạng thái không hợp lệ",
  limit: `Số tin mỗi lần tải từ 1 đến ${CHAT_MESSAGES_MAX_LIMIT}`,
  slug: "Đường dẫn cụm sân không hợp lệ",
} as const;

// Ký tự điều khiển trừ \t (09) và \n (0A); \r đã bị bỏ trước khi kiểm. Gồm C1 (U+0080–U+009F, kể cả
// U+0085) và nửa cặp surrogate lẻ (MySQL lưu thành U+FFFD, khác chuỗi đã kiểm).
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]|\p{Cs}/u;

// NFC, bỏ \r, trim, gộp tối đa 3 dòng trống liên tiếp (4 ký tự \n). Độ dài kiểm SAU bước này.
export const normalizeMessageText = (s: string): string =>
  s
    .normalize("NFC")
    .replace(/\r/g, "")
    .trim()
    .replace(/\n{5,}/g, "\n\n\n\n");

// Nội dung một tin chữ: 1..1000 ký tự UTF-16 (`.length`, không phải số ký tự Unicode của Zod),
// không ký tự điều khiển. Sai kiểu / rỗng / dài → cùng một câu.
export const messageText = z
  .string({ error: CHAT_MESSAGES.text })
  .transform(normalizeMessageText)
  .pipe(
    z
      .string()
      .refine((s) => s.length >= 1 && s.length <= CHAT_MAX_TEXT, {
        message: CHAT_MESSAGES.text,
        abort: true,
      })
      .refine((s) => !FORBIDDEN_CHARS.test(s), { message: CHAT_MESSAGES.textChars }),
  );

// Một câu tóm tắt: một dòng (gộp khoảng trắng), 1..200 ký tự, không ký tự điều khiển
const summaryItem = z
  .string({ error: CHAT_MESSAGES.summary })
  .transform((s) => collapseText(s))
  .pipe(
    z
      .string()
      .refine((s) => s.length >= 1 && s.length <= CHAT_SUMMARY_ITEM_MAX, {
        message: CHAT_MESSAGES.summary,
        abort: true,
      })
      .refine((s) => !FORBIDDEN_CHARS.test(s), { message: CHAT_MESSAGES.textChars }),
  );

// UUID v4 chữ thường (crypto.randomUUID của trình duyệt); CHAR(36) không phân biệt hoa thường nên
// chặn chữ hoa để cùng một mã không thành hai chuỗi
export const clientMsgId = z
  .string({ error: CHAT_MESSAGES.clientMsgId })
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, {
    message: CHAT_MESSAGES.clientMsgId,
  });

export const createConversationSchema = z.strictObject({
  venueId: positiveIntId,
  text: messageText,
  clientMsgId,
  summary: z
    .array(summaryItem, { error: CHAT_MESSAGES.summary })
    .max(CHAT_SUMMARY_MAX_ITEMS, CHAT_MESSAGES.summary)
    .optional(),
});

export const sendMessageSchema = z.strictObject({ text: messageText, clientMsgId });

export const readSchema = z.strictObject({ upToId: positiveIntId });

// typing / close: body rỗng. Express 5 để req.body = undefined khi không có body → coi như {}
export const emptyBodySchema = z.preprocess((v) => v ?? {}, z.strictObject({}));

const limitSchema = z
  .string({ error: CHAT_MESSAGES.limit })
  .regex(/^\d+$/, CHAT_MESSAGES.limit)
  .transform(Number)
  .pipe(
    z
      .number()
      .int(CHAT_MESSAGES.limit)
      .min(1, CHAT_MESSAGES.limit)
      .max(CHAT_MESSAGES_MAX_LIMIT, CHAT_MESSAGES.limit),
  )
  .default(CHAT_MESSAGES_PAGE);

export const messagesQuerySchema = z.object({
  before: positiveIntId.optional(),
  limit: limitSchema,
});

export const inboxQuerySchema = z.object({
  status: z.enum(["OPEN", "CLOSED"], { error: CHAT_MESSAGES.status }).default("OPEN"),
  venueId: positiveIntId.optional(),
  page: pageSchema,
});

export const customerHistoryQuerySchema = z.object({
  cursor: positiveIntId.optional(),
});

export const startQuerySchema = z.object({
  venueSlug: z
    .string({ error: CHAT_MESSAGES.slug })
    .min(1, CHAT_MESSAGES.slug)
    .max(191, CHAT_MESSAGES.slug)
    .regex(SLUG_PATTERN, CHAT_MESSAGES.slug)
    .optional(),
});

// GET /api/chat/stream?lastEventId=: cho client tự tạo lại EventSource (không gửi được header
// Last-Event-ID). Sai kiểu / định dạng KHÔNG báo lỗi: bỏ qua như header sai (chat.stream.ts kiểm số nguyên dương).
export const streamQuerySchema = z.object({
  lastEventId: z.string().optional().catch(undefined),
});

export const chatIdParamSchema = z.object({ id: positiveIntId });

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type ReadInput = z.infer<typeof readSchema>;
export type MessagesQuery = z.infer<typeof messagesQuerySchema>;
export type InboxQuery = z.infer<typeof inboxQuerySchema>;
export type CustomerHistoryQuery = z.infer<typeof customerHistoryQuerySchema>;
export type StartQuery = z.infer<typeof startQuerySchema>;
export type StreamQuery = z.infer<typeof streamQuerySchema>;
export type ChatIdParam = z.infer<typeof chatIdParamSchema>;

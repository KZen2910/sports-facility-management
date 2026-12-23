import { z } from "zod";
import { MAX_INT_ID } from "../../lib/commonSchemas";
import { NOTIFICATIONS_PAGE_DEFAULT, NOTIFICATIONS_PAGE_MAX } from "./notifications.config";

// Zod của /api/notifications (design 2.1–2.4). Mọi schema dạng strict: trường lạ → 400 BAD_REQUEST,
// nên không route nào nhận nội dung thông báo từ client (BR-06).

export const NOTIFICATION_MESSAGES = {
  idInvalid: "Mã thông báo không hợp lệ",
  cursorInvalid: "Con trỏ không hợp lệ",
  limitInvalid: "Số dòng không hợp lệ",
} as const;

const positiveId = (message: string) =>
  z.coerce.number({ error: message }).int(message).positive(message).max(MAX_INT_ID, message);

export const listQuerySchema = z.strictObject({
  cursor: positiveId(NOTIFICATION_MESSAGES.cursorInvalid).optional(),
  limit: z.coerce
    .number({ error: NOTIFICATION_MESSAGES.limitInvalid })
    .int(NOTIFICATION_MESSAGES.limitInvalid)
    .min(1, NOTIFICATION_MESSAGES.limitInvalid)
    .max(NOTIFICATIONS_PAGE_MAX, NOTIFICATION_MESSAGES.limitInvalid)
    .default(NOTIFICATIONS_PAGE_DEFAULT),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export const noQuerySchema = z.strictObject({});

export const idParamsSchema = z.strictObject({ id: positiveId(NOTIFICATION_MESSAGES.idInvalid) });
export type IdParams = z.infer<typeof idParamsSchema>;

// Không có body, hoặc {}
export const emptyBodySchema = z.preprocess((v) => v ?? {}, z.strictObject({}));

// upToId gửi số thật (không nhận chuỗi): web gửi id mới nhất đang thấy
export const readAllBodySchema = z.preprocess(
  (v) => v ?? {},
  z.strictObject({
    upToId: z
      .number({ error: NOTIFICATION_MESSAGES.idInvalid })
      .int(NOTIFICATION_MESSAGES.idInvalid)
      .positive(NOTIFICATION_MESSAGES.idInvalid)
      .max(MAX_INT_ID, NOTIFICATION_MESSAGES.idInvalid)
      .optional(),
  }),
);
export type ReadAllBody = z.infer<typeof readAllBodySchema>;

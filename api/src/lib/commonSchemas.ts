import { z } from "zod";

// Schema dùng chung cho các route quản trị (cụm sân, sân con, môn).

export const COMMON_MESSAGES = {
  idInvalid: "Mã không hợp lệ",
  isActiveInvalid: "Trạng thái không hợp lệ",
} as const;

// Giới hạn kiểu INT của MySQL: mã lớn hơn không thể tồn tại, trả 400 thay vì để Prisma báo lỗi
export const MAX_INT_ID = 2_147_483_647;

// `:id` trên đường dẫn của mọi route quản trị (cụm, sân con, môn).
export const idParamSchema = z.object({
  id: z.coerce
    .number({ error: COMMON_MESSAGES.idInvalid })
    .int(COMMON_MESSAGES.idInvalid)
    .positive(COMMON_MESSAGES.idInvalid)
    .max(MAX_INT_ID, COMMON_MESSAGES.idInvalid),
});

// Body của các route /status (cụm, sân con, môn). Chỉ nhận boolean thật, không nhận "false", 0.
export const statusSchema = z.object({
  isActive: z.boolean({ error: COMMON_MESSAGES.isActiveInvalid }),
});

export type IdParam = z.infer<typeof idParamSchema>;
export type StatusInput = z.infer<typeof statusSchema>;

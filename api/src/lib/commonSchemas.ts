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

// [Q-QA-04] KHÔNG dùng z.coerce.number() (nó đổi true → 1, [5] → 5, "0x10" → 16, "1e1" → 10,
// " 5 " → 5). Chỉ nhận số nguyên dương hoặc chuỗi chỉ gồm chữ số; body "5" vẫn nhận (cùng schema
// với query / params). Vượt INT của MySQL → 400, không để Prisma báo lỗi 500. Dùng cho courtId của
// đặt sân / báo giá và `:id` của route công khai (design booking 2.1, 2.5).
export const positiveIntId = z
  .union(
    [
      z.number(),
      z
        .string()
        .regex(/^\d+$/)
        .transform((s) => Number(s)),
    ],
    { error: COMMON_MESSAGES.idInvalid },
  )
  .pipe(
    z
      .number()
      .int(COMMON_MESSAGES.idInvalid)
      .positive(COMMON_MESSAGES.idInvalid)
      .max(MAX_INT_ID, COMMON_MESSAGES.idInvalid),
  );

// GET /api/courts/:id/booking-context
export const courtIdParamSchema = z.object({ id: positiveIntId });

export type IdParam = z.infer<typeof idParamSchema>;
export type StatusInput = z.infer<typeof statusSchema>;
export type CourtIdParam = z.infer<typeof courtIdParamSchema>;

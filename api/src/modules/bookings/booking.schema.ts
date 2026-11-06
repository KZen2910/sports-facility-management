import { z } from "zod";

// Chỉ nhận những trường khách được phép gửi.
// Giá, trạng thái, userId do server tự tính / lấy từ token, không bao giờ lấy từ body.
export const createBookingSchema = z
  .object({
    courtId: z.number().int().positive(),
    startAt: z.coerce.date(),
    endAt: z.coerce.date(),
  })
  .refine((v) => v.endAt > v.startAt, {
    message: "Giờ kết thúc phải sau giờ bắt đầu",
    path: ["endAt"],
  })
  .refine(
    (v) => v.startAt.getTime() % (30 * 60_000) === 0 && v.endAt.getTime() % (30 * 60_000) === 0,
    {
      message: "Chỉ đặt theo mốc 30 phút (ví dụ 18:00, 18:30)",
      path: ["startAt"],
    },
  );

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

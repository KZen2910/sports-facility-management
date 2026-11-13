import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";
import {
  AUTH_MESSAGES,
  confirmSchema,
  nameSchema,
  newPasswordSchema,
  phoneSchema,
  requiredPassword,
} from "../auth/auth.schema";

// Dữ liệu gửi lên của các route /api/me (design my-account 2.1). Quy tắc họ tên, số điện thoại,
// mật khẩu dùng lại từ auth.schema.ts (không viết lại). z.object bỏ trường lạ: email, role,
// passwordHash, id, tokenVersion, userId gửi kèm đều bị bỏ (AC-04.4, BR-10).

export const ME_MESSAGES = {
  tabInvalid: "Tab không hợp lệ",
  pageInvalid: "Trang không hợp lệ",
  sameAsCurrent: "Mật khẩu mới phải khác mật khẩu hiện tại",
} as const;

// GET /api/me/bookings – query
export const MY_BOOKING_TABS = ["upcoming", "past", "cancelled"] as const;
export type MyBookingTab = (typeof MY_BOOKING_TABS)[number];
export const MY_BOOKINGS_PAGE_SIZE = 10;
export const MAX_PAGE = 1000;

export const myBookingsQuerySchema = z.object({
  tab: z.enum(MY_BOOKING_TABS, { error: ME_MESSAGES.tabInvalid }).default("upcoming"),
  // Chuỗi chỉ gồm chữ số, 1..MAX_PAGE. Không z.coerce (nó nhận "1e1", " 1", "0x10" – cùng lý do
  // Q-QA-04 của booking). Mảng (?page=1&page=2) → sai kiểu → cùng câu.
  page: z
    .string({ error: ME_MESSAGES.pageInvalid })
    .regex(/^\d+$/, ME_MESSAGES.pageInvalid)
    .transform(Number)
    .pipe(
      z
        .number()
        .int(ME_MESSAGES.pageInvalid)
        .min(1, ME_MESSAGES.pageInvalid)
        .max(MAX_PAGE, ME_MESSAGES.pageInvalid),
    )
    .default(1),
});

// POST /api/me/bookings/:id/cancel – params: "abc", "0", "-1", "1.5", "1e1" → 400 "Mã không hợp lệ"
export const bookingIdParamSchema = z.object({ id: positiveIntId });

// PATCH /api/me – thay cả hai trường [TL-8]: thiếu / null / "" phone → xoá số (AC-04.3)
export const updateProfileSchema = z.object(
  { name: nameSchema, phone: phoneSchema },
  { error: AUTH_MESSAGES.bodyInvalid },
);

// POST /api/me/password
export const changePasswordSchema = z
  .object(
    {
      // Như mật khẩu đăng nhập: chỉ kiểm có nhập, tối đa 64, KHÔNG áp quy tắc BR-03
      currentPassword: requiredPassword,
      newPassword: newPasswordSchema,
      confirmPassword: confirmSchema,
    },
    { error: AUTH_MESSAGES.bodyInvalid },
  )
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: AUTH_MESSAGES.confirmMismatch,
  })
  // [Q11] so phân biệt hoa thường (TC-055)
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: ME_MESSAGES.sameAsCurrent,
  });

export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>;
export type BookingIdParam = z.infer<typeof bookingIdParamSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

import { z } from "zod";
import { Gender } from "../../generated/prisma/enums";
import { isRealDateString, vietnamDateString } from "../../utils/time";
import { SESSION_ID_PATTERN } from "../../lib/sessions/sessionId";
import { positiveIntId } from "../../lib/commonSchemas";
import { MY_BOOKING_TABS } from "../bookings/booking.mine.rules";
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
  birthDateInvalid: "Ngày sinh không hợp lệ",
  ageRange: "Tuổi phải từ 10 đến 100",
  genderInvalid: "Dữ liệu không hợp lệ",
  dataInvalid: "Dữ liệu không hợp lệ",
  sessionIdInvalid: "Mã phiên không hợp lệ",
} as const;

// GET /api/me/bookings – query. Danh sách tab nằm ở module bookings (booking.mine.rules.ts).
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

// /api/me/recurring-bookings/:id và /:id/cancel – cùng quy tắc (recurring.schema.ts)
export { type RecurringIdParam, recurringIdParamSchema } from "../recurring/recurring.schema";

export const AGE_MIN = 10;
export const AGE_MAX = 100;

const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// Tuổi tròn năm của người sinh `birth` ("YYYY-MM-DD") vào ngày `today` (ngày VN). Sinh 29/02: năm không
// nhuận tính sinh nhật là 28/02 (design 2.2).
export const ageOn = (birth: string, today: string): number => {
  const [by, bm, bd] = birth.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  const day = bm === 2 && bd === 29 && !isLeapYear(ty) ? 28 : bd;
  return ty - by - (tm < bm || (tm === bm && td < day) ? 1 : 0);
};

const emptyToNull = (v: unknown) => (v === "" ? null : v);

// "" → null (xoá). Chuỗi phải đúng dạng, là ngày có thật, không ở tương lai (theo ngày VN hôm nay,
// đọc lúc parse), tuổi 10–100. Thiếu trường = giữ nguyên (TQ-3).
export const birthDateSchema = z.preprocess(
  emptyToNull,
  z
    .string({ error: ME_MESSAGES.birthDateInvalid })
    .superRefine((value, ctx) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !isRealDateString(value)) {
        ctx.addIssue({ code: "custom", message: ME_MESSAGES.birthDateInvalid });
        return;
      }
      const today = vietnamDateString(new Date());
      if (value > today) {
        ctx.addIssue({ code: "custom", message: ME_MESSAGES.birthDateInvalid });
        return;
      }
      const age = ageOn(value, today);
      if (age < AGE_MIN || age > AGE_MAX) {
        ctx.addIssue({ code: "custom", message: ME_MESSAGES.ageRange });
      }
    })
    .nullable()
    .optional(),
);

export const genderSchema = z.preprocess(
  emptyToNull,
  z.enum(Gender, { error: ME_MESSAGES.genderInvalid }).nullable().optional(),
);

// PATCH /api/me – thay cả họ tên và số điện thoại [TL-8]: thiếu / null / "" phone → xoá số (AC-04.3).
// account-tabs: thêm birthDate, gender (thiếu = giữ nguyên, null / "" = xoá)
export const updateProfileSchema = z.object(
  { name: nameSchema, phone: phoneSchema, birthDate: birthDateSchema, gender: genderSchema },
  { error: AUTH_MESSAGES.bodyInvalid },
);

// PATCH /api/me/notification-preferences – một nhóm tắt được mỗi request (design 9.2.2). Nhóm bắt buộc
// (venueChanges), nhóm lạ, enabled sai kiểu → 400; trường lạ (userId…) bị bỏ.
export const updateNotificationPrefSchema = z.object(
  {
    group: z.enum(["bookingConfirmation", "selfCancellation"], {
      error: ME_MESSAGES.dataInvalid,
    }),
    enabled: z.boolean({ error: ME_MESSAGES.dataInvalid }),
  },
  { error: AUTH_MESSAGES.bodyInvalid },
);

// DELETE /api/me/sessions/:id – `public_id` 22 ký tự base64url; sai dạng → 400 trước khi tra DB
export const sessionIdParamSchema = z.object({
  id: z
    .string({ error: ME_MESSAGES.sessionIdInvalid })
    .regex(SESSION_ID_PATTERN, ME_MESSAGES.sessionIdInvalid),
});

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
export type UpdateNotificationPrefInput = z.infer<typeof updateNotificationPrefSchema>;
export type SessionIdParam = z.infer<typeof sessionIdParamSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

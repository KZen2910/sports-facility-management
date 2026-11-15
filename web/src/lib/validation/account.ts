import { z } from "zod";
import {
  AUTH_MESSAGES,
  confirmSchema,
  nameSchema,
  newPasswordSchema,
  phoneSchema,
  requiredPassword,
} from "./auth";

// Schema 2 form của /account (design my-account 4.2). Ghép từ phần export của validation/auth.ts,
// cùng quy tắc và cùng câu với api/src/modules/me/me.schema.ts (test account.parity.test.ts).

export const ACCOUNT_MESSAGES = {
  sameAsCurrent: "Mật khẩu mới phải khác mật khẩu hiện tại",
} as const;

// PATCH /api/me thay cả hai trường [TL-8]: phone trống → undefined → JSON bỏ trường → API xoá số.
export const profileFormSchema = z.object({ name: nameSchema, phone: phoneSchema });

export const changePasswordFormSchema = z
  .object({
    currentPassword: requiredPassword,
    newPassword: newPasswordSchema,
    confirmPassword: confirmSchema,
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: AUTH_MESSAGES.confirmMismatch,
  })
  // [Q11] so phân biệt hoa thường
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: ACCOUNT_MESSAGES.sameAsCurrent,
  });

/** Giá trị các ô (luôn là chuỗi, ô trống là ""). */
export type ProfileFormValues = { name: string; phone: string };
export type ChangePasswordFormValues = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

/** Dữ liệu đã qua kiểm tra, gửi lên API. */
export type ProfileInput = z.output<typeof profileFormSchema>;
export type ChangePasswordInput = z.output<typeof changePasswordFormSchema>;

import { z } from "zod";
import { isRealDate, vnToday } from "@/features/browse/dates";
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
  birthDateInvalid: "Ngày sinh không hợp lệ",
  ageRange: "Tuổi phải từ 10 đến 100",
  genderInvalid: "Dữ liệu không hợp lệ",
} as const;

export const AGE_MIN = 10;
export const AGE_MAX = 100;
export const GENDERS = ["MALE", "FEMALE", "OTHER", "UNDISCLOSED"] as const;
export type Gender = (typeof GENDERS)[number];

const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Tuổi tròn năm của người sinh `birth` ("YYYY-MM-DD") vào ngày `today` (ngày VN); sinh 29/02 năm không nhuận tính 28/02. */
export const ageOn = (birth: string, today: string): number => {
  const [by, bm, bd] = birth.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  const day = bm === 2 && bd === 29 && !isLeapYear(ty) ? 28 : bd;
  return ty - by - (tm < bm || (tm === bm && td < day) ? 1 : 0);
};

const emptyToNull = (v: unknown) => (v === "" ? null : v);

const VN_DATE_INPUT = /^(\d{2})\/(\d{2})\/(\d{4})$/;
/** Ô ngày nhập "dd/MM/yyyy" → "YYYY-MM-DD" (chuỗi khác dạng giữ nguyên để schema báo lỗi). */
const vnInputToIso = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  const match = VN_DATE_INPUT.exec(v.trim());
  return match ? `${match[3]}-${match[2]}-${match[1]}` : v.trim();
};

// Cùng quy tắc với API (me.schema.ts): "" → null; đúng dạng, ngày có thật, không ở tương lai (theo ngày
// VN), tuổi 10–100. Nhận thêm "dd/MM/yyyy" từ ô nhập của form (đổi sang ISO trước khi kiểm).
export const birthDateSchema = z.preprocess(
  (v) => emptyToNull(vnInputToIso(v)),
  z
    .string({ error: ACCOUNT_MESSAGES.birthDateInvalid })
    .superRefine((value, ctx) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !isRealDate(value)) {
        ctx.addIssue({ code: "custom", message: ACCOUNT_MESSAGES.birthDateInvalid });
        return;
      }
      const today = vnToday(new Date());
      if (value > today) {
        ctx.addIssue({ code: "custom", message: ACCOUNT_MESSAGES.birthDateInvalid });
        return;
      }
      const age = ageOn(value, today);
      if (age < AGE_MIN || age > AGE_MAX) {
        ctx.addIssue({ code: "custom", message: ACCOUNT_MESSAGES.ageRange });
      }
    })
    .nullable()
    .optional(),
);

export const genderSchema = z.preprocess(
  emptyToNull,
  z.enum(GENDERS, { error: ACCOUNT_MESSAGES.genderInvalid }).nullable().optional(),
);

// PATCH /api/me thay cả hai trường [TL-8]: phone trống → undefined → JSON bỏ trường → API xoá số.
export const profileFormSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  birthDate: birthDateSchema,
  gender: genderSchema,
});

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
export type ProfileFormValues = {
  name: string;
  phone: string;
  /** "dd/MM/yyyy" hoặc "" */
  birthDate: string;
  /** Gender hoặc "" (chưa chọn) */
  gender: string;
};
export type ChangePasswordFormValues = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

/** Dữ liệu đã qua kiểm tra, gửi lên API. */
export type ProfileInput = z.output<typeof profileFormSchema>;
export type ChangePasswordInput = z.output<typeof changePasswordFormSchema>;

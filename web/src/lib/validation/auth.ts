import { z } from "zod";

// Schema form đăng ký / đăng nhập. Cùng quy tắc và cùng câu thông báo với
// api/src/modules/auth/auth.schema.ts (BR-01..BR-04, BR-13, BR-19): sửa một bên thì sửa cả bên kia,
// test auth.test.ts chạy cùng bộ dữ liệu với test của API để phát hiện lệch.

export const AUTH_MESSAGES = {
  nameRequired: "Vui lòng nhập họ tên",
  nameLength: "Họ tên cần từ 2 đến 100 ký tự",
  nameInvalidChars: "Họ tên chứa ký tự không hợp lệ",
  emailRequired: "Vui lòng nhập email",
  emailInvalid: "Email không hợp lệ",
  passwordRequired: "Vui lòng nhập mật khẩu",
  passwordPolicy: "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số",
  passwordMax: "Mật khẩu tối đa 64 ký tự",
  confirmRequired: "Vui lòng nhập lại mật khẩu",
  confirmMismatch: "Mật khẩu nhập lại không khớp",
  phoneInvalid: "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0",
} as const;

const PASSWORD_MAX = 64;
const EMAIL_MAX = 191;

// Thiếu trường (undefined / null) → "Vui lòng nhập ..."; sai kiểu → câu sai định dạng.
const requiredString = <T extends z.ZodType<unknown, string>>(
  requiredMessage: string,
  invalidMessage: string,
  rules: T,
) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined || issue.input === null ? requiredMessage : invalidMessage,
    })
    .pipe(rules);

// Email: bỏ khoảng trắng hai đầu, đổi về chữ thường rồi mới kiểm tra (BR-02).
export const emailSchema = requiredString(
  AUTH_MESSAGES.emailRequired,
  AUTH_MESSAGES.emailInvalid,
  z
    .string()
    .trim()
    .toLowerCase()
    .min(1, { message: AUTH_MESSAGES.emailRequired, abort: true })
    .pipe(z.email(AUTH_MESSAGES.emailInvalid).max(EMAIL_MAX, AUTH_MESSAGES.emailInvalid)),
);

// Mật khẩu KHÔNG trim: khoảng trắng là một phần mật khẩu. Chỉ chữ Latin tính là "chữ cái" (Q-QA-02).
export const newPasswordSchema = requiredString(
  AUTH_MESSAGES.passwordRequired,
  AUTH_MESSAGES.passwordPolicy,
  z
    .string()
    .min(1, { message: AUTH_MESSAGES.passwordRequired, abort: true })
    .max(PASSWORD_MAX, AUTH_MESSAGES.passwordMax)
    .refine((v) => v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v), {
      message: AUTH_MESSAGES.passwordPolicy,
    }),
);

/** Chuẩn hoá số điện thoại (Q-QA-03/04): rỗng → không nhập; bỏ dấu cách, gạch; "+84" → "0". */
export const normalizePhone = (value: unknown): unknown => {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== "string") return value;
  const compact = value.replace(/[\s-]/g, "");
  if (compact === "") return undefined;
  return compact.startsWith("+84") ? `0${compact.slice(3)}` : compact;
};

export const phoneSchema = z
  .preprocess(
    normalizePhone,
    z
      .string({ error: AUTH_MESSAGES.phoneInvalid })
      .regex(/^0\d{9}$/, AUTH_MESSAGES.phoneInvalid)
      .optional(),
  )
  .optional();

// Họ tên: chuẩn hoá Unicode NFC rồi trim TRƯỚC khi đếm độ dài (giống API, design my-account 2.1
// [TL-6]): chữ Việt dạng tổ hợp (NFD, dán từ macOS) có nhiều mã hơn số chữ người dùng thấy.
// Chặn ký tự điều khiển (\p{Cc}: tab, xuống dòng, NUL...) và ký tự định dạng vô hình (\p{Cf}: khoảng
// trắng độ rộng 0, dấu đảo hướng chữ U+202E...) giống API (review L3): tên giả mạo trông như người khác.
export const NAME_MIN = 2;
export const NAME_MAX = 100;
const INVISIBLE_OR_CONTROL = /[\p{Cc}\p{Cf}]/u;
export const nameSchema = z
  .string({
    error: (issue) =>
      issue.input === undefined || issue.input === null
        ? AUTH_MESSAGES.nameRequired
        : AUTH_MESSAGES.nameLength,
  })
  .transform((v) => v.normalize("NFC").trim())
  .pipe(
    z
      .string()
      .min(1, { message: AUTH_MESSAGES.nameRequired, abort: true })
      .min(NAME_MIN, AUTH_MESSAGES.nameLength)
      .max(NAME_MAX, AUTH_MESSAGES.nameLength),
  )
  .refine((v) => !INVISIBLE_OR_CONTROL.test(v), AUTH_MESSAGES.nameInvalidChars);

/** Ô "nhập lại mật khẩu": chỉ kiểm có nhập; so khớp ở refine của object. */
export const confirmSchema = requiredString(
  AUTH_MESSAGES.confirmRequired,
  AUTH_MESSAGES.confirmMismatch,
  z.string().min(1, AUTH_MESSAGES.confirmRequired),
);

/**
 * Mật khẩu đang dùng (đăng nhập, mật khẩu hiện tại khi đổi): chỉ kiểm có nhập, tối đa 64, KHÔNG áp
 * quy tắc BR-03 (không lộ quy tắc mật khẩu).
 */
export const requiredPassword = requiredString(
  AUTH_MESSAGES.passwordRequired,
  AUTH_MESSAGES.passwordRequired,
  z
    .string()
    .min(1, { message: AUTH_MESSAGES.passwordRequired, abort: true })
    .max(PASSWORD_MAX, AUTH_MESSAGES.passwordMax),
);

export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: confirmSchema,
    phone: phoneSchema,
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: AUTH_MESSAGES.confirmMismatch,
    path: ["confirmPassword"],
  });

// Đăng nhập chỉ kiểm tra có nhập, không áp quy tắc BR-03 (không lộ quy tắc mật khẩu).
export const loginSchema = z.object({
  email: emailSchema,
  password: requiredPassword,
});

/** Giá trị các ô trong form (luôn là chuỗi, ô trống là ""). */
export type RegisterFormValues = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone: string;
};
export type LoginFormValues = { email: string; password: string };

/** Dữ liệu đã qua kiểm tra, gửi lên API. */
export type RegisterInput = z.output<typeof registerSchema>;
export type LoginInput = z.output<typeof loginSchema>;

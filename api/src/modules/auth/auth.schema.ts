import { z } from "zod";
import { nfcText } from "../../lib/zodText";

// Quy tắc dữ liệu đăng ký / đăng nhập (BR-01..BR-04). Web dùng cùng quy tắc và cùng câu
// thông báo ở web/src/lib/validation/auth.ts (BR-13).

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
  bodyInvalid: "Dữ liệu gửi lên phải là JSON",
} as const;

const PASSWORD_MAX = 64;
const EMAIL_MAX = 191;

// Thiếu trường (undefined / null) → "Vui lòng nhập ..."; sai kiểu (số, mảng...) → câu sai định dạng.
// Dùng pipe để khi sai kiểu thì dừng luôn, không chạy tiếp các kiểm tra độ dài (mảng cũng có length).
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

// Mật khẩu KHÔNG trim: khoảng trắng là một phần mật khẩu.
// Chỉ chữ Latin tính là "chữ cái" (đã chốt Q-QA-02). Tối đa 64 ký tự để không vượt 72 byte
// mà bcrypt dùng (mật khẩu nhiều ký tự có dấu vẫn có thể vượt; chấp nhận ở bản 1).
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

// Số điện thoại tuỳ chọn (Q-QA-03/04): null / "" coi như không nhập; bỏ dấu cách, dấu gạch;
// "+84" đổi thành "0". Kiểu khác (ví dụ số) để nguyên cho Zod báo lỗi.
const normalizePhone = (value: unknown): unknown => {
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

// Họ tên: chuẩn hoá Unicode NFC rồi trim TRƯỚC khi đếm độ dài, giống tên cụm sân (venues Q-QA-07).
// Áp cho cả đăng ký và sửa hồ sơ (design my-account 2.1 [TL-6]). Sai kiểu → câu độ dài.
// Chặn ký tự điều khiển (\p{Cc}: tab, xuống dòng, NUL...) và ký tự định dạng vô hình (\p{Cf}: gồm
// U+200B–U+200F khoảng trắng / nối độ rộng 0 và dấu hướng LRM/RLM, U+202A–U+202E và U+2066–U+2069
// điều khiển hướng chữ, U+FEFF): họ tên hiện ở lịch nhân viên, email, trang quản lý; các ký tự này
// làm tên giả mạo trông giống người khác hoặc đảo ngược chữ hiển thị (review L3).
export const NAME_MIN = 2;
export const NAME_MAX = 100;
const INVISIBLE_OR_CONTROL = /[\p{Cc}\p{Cf}]/u;
export const nameSchema = nfcText(NAME_MIN, NAME_MAX, {
  required: AUTH_MESSAGES.nameRequired,
  length: AUTH_MESSAGES.nameLength,
}).refine((v) => !INVISIBLE_OR_CONTROL.test(v), AUTH_MESSAGES.nameInvalidChars);

// Ô "nhập lại mật khẩu": chỉ kiểm có nhập; so khớp ở refine của object.
export const confirmSchema = requiredString(
  AUTH_MESSAGES.confirmRequired,
  AUTH_MESSAGES.confirmMismatch,
  z.string().min(1, AUTH_MESSAGES.confirmRequired),
);

// Mật khẩu đang dùng (đăng nhập, mật khẩu hiện tại khi đổi): chỉ kiểm có nhập, tối đa 64,
// KHÔNG áp quy tắc BR-03 (không lộ quy tắc mật khẩu).
export const requiredPassword = requiredString(
  AUTH_MESSAGES.passwordRequired,
  AUTH_MESSAGES.passwordRequired,
  z
    .string()
    .min(1, { message: AUTH_MESSAGES.passwordRequired, abort: true })
    .max(PASSWORD_MAX, AUTH_MESSAGES.passwordMax),
);

// z.object mặc định bỏ trường lạ (role, id, passwordHash...) → chống gán vai trò qua body.
export const registerSchema = z
  .object(
    {
      name: nameSchema,
      email: emailSchema,
      password: newPasswordSchema,
      confirmPassword: confirmSchema,
      phone: phoneSchema,
    },
    { error: AUTH_MESSAGES.bodyInvalid },
  )
  .refine((v) => v.password === v.confirmPassword, {
    message: AUTH_MESSAGES.confirmMismatch,
    path: ["confirmPassword"],
  });

// Đăng nhập chỉ kiểm tra có nhập, không áp quy tắc BR-03 (không lộ quy tắc mật khẩu).
export const loginSchema = z.object(
  {
    email: emailSchema,
    password: requiredPassword,
  },
  { error: AUTH_MESSAGES.bodyInvalid },
);

// ----- Quên mật khẩu bằng OTP (forgot-password-otp, ADR-0031) -----
export const RESET_MESSAGES = {
  codeInvalid: "Mã xác nhận gồm 6 chữ số",
} as const;

// Mã 6 số: bỏ khoảng trắng và dấu "-" (dán "012 345", "012-345"), giữ nguyên số 0 ở đầu (chuỗi, không ép
// số). Thiếu / sai kiểu / sai dạng đều dùng một câu.
export const resetCodeSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.replace(/[\s-]/g, "") : value),
  z
    .string({ error: RESET_MESSAGES.codeInvalid })
    .regex(/^\d{6}$/, { message: RESET_MESSAGES.codeInvalid }),
);

// strictObject (khác registerSchema): trường lạ → 400 (AC-01.4, BR-02).
export const forgotPasswordSchema = z.strictObject(
  { email: emailSchema },
  { error: AUTH_MESSAGES.bodyInvalid },
);

// Tên trường giống changePasswordSchema của my-account. KHÔNG bắt mật khẩu mới khác mật khẩu cũ (Q9).
export const resetPasswordSchema = z
  .strictObject(
    {
      email: emailSchema,
      code: resetCodeSchema,
      newPassword: newPasswordSchema,
      confirmPassword: confirmSchema,
    },
    { error: AUTH_MESSAGES.bodyInvalid },
  )
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: AUTH_MESSAGES.confirmMismatch,
    path: ["confirmPassword"],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

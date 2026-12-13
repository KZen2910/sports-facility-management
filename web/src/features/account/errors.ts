import { isApiError } from "@/lib/api";
import { parseFieldErrors, type FieldError } from "@/lib/form-errors";

// Lỗi của 2 form /account theo error.code (design my-account 4.2, bảng 4.3). Không câu nào chứa mã
// HTTP hay tên mã. Lỗi mạng / máy chủ / mã lạ → "Không lưu được, vui lòng thử lại" (dữ liệu form giữ).

export const SAVE_FALLBACK_MESSAGE = "Không lưu được, vui lòng thử lại";
export const PASSWORD_CHANGE_CONFLICT = "PASSWORD_CHANGE_CONFLICT";

const BAD_REQUEST_MESSAGE = "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại";
// 403 DEMO_ACCOUNT_READONLY (design 2.10, review bảo mật M1): tài khoản thử dùng chung trên bản demo
export const DEMO_ACCOUNT_READONLY = "DEMO_ACCOUNT_READONLY";
// (bảng 4.3: câu như API)
const DEMO_READONLY_MESSAGE = "Tài khoản demo không cho đổi mật khẩu hoặc hồ sơ";

export const PROFILE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  BAD_REQUEST: BAD_REQUEST_MESSAGE,
  [DEMO_ACCOUNT_READONLY]: DEMO_READONLY_MESSAGE,
  TOO_MANY_REQUESTS: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút",
};

export const PASSWORD_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  BAD_REQUEST: BAD_REQUEST_MESSAGE,
  INVALID_CURRENT_PASSWORD: "Mật khẩu hiện tại không đúng",
  [DEMO_ACCOUNT_READONLY]: DEMO_READONLY_MESSAGE,
  // [Q-QA-02] đổi song song ở tab / máy khác: không đăng xuất, mời tải lại trang
  [PASSWORD_CHANGE_CONFLICT]: "Mật khẩu vừa được đổi ở nơi khác, vui lòng tải lại trang",
  TOO_MANY_REQUESTS: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút",
};

export type AccountFormOutcome<F extends string> =
  /** 401: chuyển /login?next=/account/<tab> (AC-04.5, AC-05.5). */
  | { kind: "login" }
  | {
      kind: "form";
      /** Lỗi dưới từng ô. */
      fieldErrors: FieldError<F>[];
      /** Khối báo phía trên form; null khi mọi lỗi đã gắn vào ô. */
      banner: string | null;
      /** 409 PASSWORD_CHANGE_CONFLICT: khối báo kèm nút "Tải lại trang". */
      conflict: boolean;
    };

type Options<F extends string> = {
  fields: readonly F[];
  messages: Readonly<Record<string, string>>;
  /** Mã lỗi nghiệp vụ hiện dưới một ô, ví dụ INVALID_CURRENT_PASSWORD → currentPassword. */
  fieldCodes?: Readonly<Partial<Record<string, F>>>;
};

export function accountFormOutcome<F extends string>(
  error: unknown,
  { fields, messages, fieldCodes = {} }: Options<F>,
): AccountFormOutcome<F> {
  if (!isApiError(error)) {
    return { kind: "form", fieldErrors: [], banner: SAVE_FALLBACK_MESSAGE, conflict: false };
  }
  if (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED") return { kind: "login" };

  const message = messages[error.code];
  const field = fieldCodes[error.code];
  if (field && message) {
    return { kind: "form", fieldErrors: [{ field, message }], banner: null, conflict: false };
  }
  // 400 BAD_REQUEST: câu theo ô trong details (cùng câu với schema form, parity)
  if (error.code === "BAD_REQUEST") {
    const fieldErrors = parseFieldErrors(error.details, fields);
    if (fieldErrors.length > 0) return { kind: "form", fieldErrors, banner: null, conflict: false };
  }
  return {
    kind: "form",
    fieldErrors: [],
    banner: message ?? SAVE_FALLBACK_MESSAGE,
    conflict: error.code === PASSWORD_CHANGE_CONFLICT,
  };
}

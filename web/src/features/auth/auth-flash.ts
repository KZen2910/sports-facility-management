// Chuyển email và thông báo giữa /login và /forgot-password khi điều hướng phía client (forgot-password-otp
// BR-15). Chỉ nằm trong bộ nhớ của module: không URL, không localStorage, không sessionStorage, nên
// tải lại trang là mất (email không lọt vào lịch sử trình duyệt hay log). Đọc xong thì xoá.

export type AuthFlash = { email?: string; notice?: string };

let flash: AuthFlash = {};

/** Ghi giá trị cho lần đọc kế tiếp (ghi đè giá trị cũ, bỏ trường rỗng). */
export function setAuthFlash(next: AuthFlash): void {
  flash = {
    ...(next.email ? { email: next.email } : {}),
    ...(next.notice ? { notice: next.notice } : {}),
  };
}

/** Xem mà chưa xoá. Component dùng cái này khi khởi tạo state rồi xoá trong effect, để StrictMode
 * (gọi hàm khởi tạo hai lần) không làm mất giá trị. */
export const peekAuthFlash = (): AuthFlash => flash;

export function clearAuthFlash(): void {
  flash = {};
}

/** Đọc một lần: trả giá trị rồi xoá ngay. */
export function takeAuthFlash(): AuthFlash {
  const current = flash;
  flash = {};
  return current;
}

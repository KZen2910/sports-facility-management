// Chuỗi mã check-in "SFC1.<bookingId>.<exp>.<sig>" (ADR-0015): sig là 22 ký tự base64url. Web chỉ
// kiểm DẠNG để khỏi gửi lên máy chủ những mã QR của nơi khác; chữ ký do máy chủ kiểm.

export const CHECK_IN_CODE_PATTERN = /^SFC1\.\d{1,12}\.\d{1,12}\.[A-Za-z0-9_-]{22}$/;

/** Bỏ khoảng trắng và xuống dòng (nhập tay hay dán từ email hay dính). */
export function normalizeCode(raw: string): string {
  return raw.replace(/\s+/g, "");
}

/** Có đúng dạng mã check-in của hệ thống này không (sau khi chuẩn hoá). */
export function isCheckInCode(raw: string): boolean {
  return CHECK_IN_CODE_PATTERN.test(normalizeCode(raw));
}

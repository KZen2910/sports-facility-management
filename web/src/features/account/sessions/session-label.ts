// Nhãn thiết bị của một phiên đăng nhập (account-tabs 9.7). Hàm thuần; API có thể trả browser / os là null.

export type SessionDevice = { browser: string | null; os: string | null };

export const UNKNOWN_BROWSER = "Trình duyệt không xác định";
export const UNKNOWN_IP = "IP không rõ";

/** "Chrome · Windows"; chỉ có một nửa thì chỉ hiện nửa đó; không có gì → "Trình duyệt không xác định". */
export function deviceLabel({ browser, os }: SessionDevice): string {
  const parts = [browser, os].filter((part): part is string => !!part && part.trim() !== "");
  return parts.length > 0 ? parts.join(" · ") : UNKNOWN_BROWSER;
}

const MOBILE_OS = /^(android|ios|iphone|ipad|ipados)/i;

/** Thiết bị di động (icon Smartphone) hay máy tính (icon Monitor), đoán theo hệ điều hành. */
export const isMobileOs = (os: string | null): boolean => !!os && MOBILE_OS.test(os.trim());

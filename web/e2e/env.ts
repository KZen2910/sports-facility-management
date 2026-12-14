import { randomBytes } from "node:crypto";

// Cấu hình dùng chung cho playwright.config.ts và test E2E. Cổng khác hẳn dev (API 5000, web 3000) để
// chạy E2E song song với `npm run dev` mà không đụng nhau.
export const E2E_API_PORT = 5100;
export const E2E_WEB_PORT = 3100;
export const E2E_API_URL = `http://localhost:${E2E_API_PORT}`;
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;

/**
 * storageState rỗng. BẮT BUỘC cho mọi context dùng để ĐĂNG NHẬP: `browser.newContext()` và
 * `request.newContext()` (cả bản import từ @playwright/test) kế thừa `use.storageState` của test
 * (cookie phiên dùng chung); đăng nhập khi cookie đó đang gửi kèm sẽ thu hồi phiên dùng chung (AC-07.4b).
 */
export const NO_SESSION = { cookies: [], origins: [] };

export const DEMO_PASSWORD = "Demo@12345";

export const ACCOUNTS = {
  customer: { email: "customer@demo.local", file: "e2e/.auth/customer.json" },
  staff: { email: "staff@demo.local", file: "e2e/.auth/staff.json" },
  admin: { email: "admin@demo.local", file: "e2e/.auth/admin.json" },
} as const;

// Tên khách tạo riêng cho test check-in (api/scripts/e2e-prepare.ts)
export const CHECKIN_CUSTOMER_NAME = "Khách Kiểm Thử E2E";

/**
 * Sinh bí mật ngẫu nhiên MỖI LẦN chạy (không commit giá trị nào). API production từ chối chuỗi mẫu nên
 * không thể dùng giá trị cố định. Playwright nạp config ở tiến trình chính rồi ở từng worker: `??=`
 * giữ giá trị đã sinh ở tiến trình chính (worker thừa hưởng process.env) để mọi nơi dùng cùng một bộ.
 */
export function ensureSecrets(): {
  JWT_SECRET: string;
  INTERNAL_API_KEY: string;
  CHECKIN_QR_SECRET: string;
  PASSWORD_RESET_SECRET: string;
} {
  process.env["E2E_JWT_SECRET"] ??= randomBytes(48).toString("hex");
  process.env["E2E_INTERNAL_API_KEY"] ??= randomBytes(32).toString("hex");
  process.env["E2E_CHECKIN_QR_SECRET"] ??= randomBytes(32).toString("hex");
  process.env["E2E_PASSWORD_RESET_SECRET"] ??= randomBytes(32).toString("hex");
  return {
    JWT_SECRET: process.env["E2E_JWT_SECRET"],
    INTERNAL_API_KEY: process.env["E2E_INTERNAL_API_KEY"],
    CHECKIN_QR_SECRET: process.env["E2E_CHECKIN_QR_SECRET"],
    PASSWORD_RESET_SECRET: process.env["E2E_PASSWORD_RESET_SECRET"],
  };
}

/** Database riêng cho E2E (tên phải kết thúc "_e2e", api/scripts/e2e-prepare.ts kiểm lại). */
export function e2eDatabaseUrl(): string {
  const url = process.env["E2E_DATABASE_URL"];
  if (!url) {
    throw new Error(
      "Thiếu E2E_DATABASE_URL (ví dụ mysql://root:matkhau@127.0.0.1:3307/sports_facility_e2e). " +
        "Xem docs/testing.md.",
    );
  }
  return url;
}

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Browser, type BrowserContext } from "@playwright/test";
import { DEMO_PASSWORD, NO_SESSION } from "./env";

// Bộ tài khoản khách DÙNG MỘT LẦN cho test cần "khách mới" (đổi mật khẩu, thu hồi phiên, tạo token...).
//
// Vì sao không đăng ký mới trong test: /api/auth/register có giới hạn 5 lần / giờ / IP và limiter này
// KHÔNG được nới cho E2E (rateLimitRelax.ts), mà mọi test đi từ một IP. Tài khoản được tạo sẵn bởi
// api/scripts/e2e-prepare.ts (e2e-pool-NN@e2e.local, mật khẩu demo); đăng nhập đúng không bị tính vào
// giới hạn đăng nhập.
//
// Vì sao không dùng chung tài khoản demo: đăng xuất, đổi mật khẩu, thu hồi phiên (ADR-0030) sẽ giết
// phiên trong storageState của mọi spec sau. Mỗi lần gọi lấy một tài khoản chưa dùng (con trỏ ghi ở
// e2e/.auth/pool-cursor.txt, đặt lại về 0 trong auth.setup.ts; worker khởi động lại sau test lỗi vẫn đọc
// đúng con trỏ).
export const POOL_SIZE = 40;
const CURSOR_FILE = path.join("e2e", ".auth", "pool-cursor.txt");

export const poolEmail = (n: number): string => `e2e-pool-${String(n).padStart(2, "0")}@e2e.local`;

export function resetPoolCursor(): void {
  mkdirSync(path.dirname(CURSOR_FILE), { recursive: true });
  writeFileSync(CURSOR_FILE, "0", "utf8");
}

export function nextPoolEmail(): string {
  let used = 0;
  try {
    used = Number.parseInt(readFileSync(CURSOR_FILE, "utf8"), 10) || 0;
  } catch (error) {
    // Chỉ bỏ qua "chưa có file" (bắt đầu từ 0); lỗi khác (quyền, đĩa) phải nổi lên.
    // Đọc rồi ghi con trỏ không nguyên tử, an toàn vì playwright.config.ts đặt `workers: 1` (một
    // tiến trình gọi tuần tự) và `reuseExistingServer: false` (không có lần chạy khác dùng chung).
    const missing = error instanceof Error && "code" in error && error.code === "ENOENT";
    if (!missing) throw error;
  }
  if (used >= POOL_SIZE) throw new Error(`Hết ${POOL_SIZE} tài khoản khách thử (e2e-prepare.ts)`);
  writeFileSync(CURSOR_FILE, String(used + 1), "utf8");
  return poolEmail(used + 1);
}

/**
 * Context mới, chưa có cookie, đăng nhập bằng `email` (API, như trình duyệt).
 * storageState rỗng BẮT BUỘC: browser.newContext() kế thừa `use.storageState` của describe (cookie khách
 * demo dùng chung); đăng nhập khi cookie đang gửi kèm sẽ thu hồi phiên đó (AC-07.4b).
 */
export async function loginContext(browser: Browser, email: string): Promise<BrowserContext> {
  const context = await browser.newContext({
    storageState: NO_SESSION,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
  });
  expect(await context.cookies(), "context đăng nhập phải chưa có cookie").toEqual([]);
  const response = await context.request.post("/api/auth/login", {
    data: { email, password: DEMO_PASSWORD },
  });
  expect(response.status(), `đăng nhập ${email}`).toBe(200);
  return context;
}

/** Khách chưa dùng, đã đăng nhập trong một context riêng. */
export async function newPoolCustomer(
  browser: Browser,
): Promise<{ context: BrowserContext; email: string }> {
  const email = nextPoolEmail();
  return { context: await loginContext(browser, email), email };
}

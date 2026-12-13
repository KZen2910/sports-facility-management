import { expect, test, type Page } from "@playwright/test";
import { loginContext, nextPoolEmail } from "./account-pool";
import { DEMO_PASSWORD, NO_SESSION } from "./env";
import {
  KNOWN_CODE,
  NEW_PASSWORD,
  RESET_DONE_NOTICE,
  WRONG_CODE,
  insertResetCode,
} from "./reset-code-support";

// forgot-password-otp TC-1095..TC-1098, TC-1100 (E2E, CHỈ chạy ở CI; KHÔNG chạy cục bộ). Mã đặt lại do
// helper chèn vào DB *_e2e (TQ-6, reset-code-support.ts). Limiter của hai route này KHÔNG được nới (5 /
// 15 phút / IP, cả lần chạy dùng chung một IP), nên cả spec (kèm forgot-password.mobile.spec.ts) giữ
// <= 4 request mỗi route: gửi mã 3 lần (TC-1095, mobile, TC-1100), đặt lại 4 lần (TC-1095 x2, TC-1097/1098
// x1, mobile x1).
// Mỗi bài dùng MỘT khách của pool (account-pool.ts): đặt lại thu hồi mọi phiên của khách đó nên không
// được dùng tài khoản demo dùng chung. Context chưa có cookie (NO_SESSION).

test.use({ storageState: NO_SESSION });
// Giới hạn 5 lần / 15 phút / IP không được nới cho E2E: retry sẽ gặp 429 và che lỗi thật, nên không retry.
test.describe.configure({ retries: 0 });

const fillReset = async (page: Page, code: string, password = NEW_PASSWORD) => {
  await page.getByLabel("Mã xác nhận").fill(code);
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill(password);
  await page.getByLabel("Nhập lại mật khẩu mới").fill(password);
};

test.describe("quên mật khẩu bằng OTP", () => {
  test("TC-1095, TC-1096: /login → quên mật khẩu → mã sai báo lỗi → mã đúng → /login có thông báo → đăng nhập mật khẩu mới", async ({
    page,
  }) => {
    const email = nextPoolEmail();
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("link", { name: "Quên mật khẩu?" }).click();

    // Email điền sẵn, không nằm trên URL
    await expect(page).toHaveURL((url) => url.pathname === "/forgot-password" && url.search === "");
    await expect(page.getByRole("heading", { level: 1, name: "Quên mật khẩu" })).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(email);
    await page.getByRole("button", { name: "Gửi mã" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Nhập mã xác nhận" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Gửi lại mã sau \d+ giây$/ })).toBeDisabled();
    insertResetCode(email, KNOWN_CODE);

    // Mã sai: lỗi tiếng Việt, ở lại bước 2, xoá ô mã, focus ô mã, giữ mật khẩu
    await fillReset(page, WRONG_CODE);
    await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Mã xác nhận không đúng" }),
    ).toContainText(
      "Mã xác nhận không đúng hoặc đã hết hạn. Nếu đã nhập sai nhiều lần, vui lòng gửi mã mới",
    );
    await expect(page.getByLabel("Mã xác nhận")).toHaveValue("");
    await expect(page.getByLabel("Mã xác nhận")).toBeFocused();
    await expect(page.getByLabel("Mật khẩu mới", { exact: true })).toHaveValue(NEW_PASSWORD);
    await expect(page.getByRole("heading", { level: 1, name: "Nhập mã xác nhận" })).toBeVisible();

    // Mã đúng, dán dạng có dấu gạch
    await page.getByLabel("Mã xác nhận").fill(`${KNOWN_CODE.slice(0, 3)}-${KNOWN_CODE.slice(3)}`);
    await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();

    await expect(page).toHaveURL((url) => url.pathname === "/login");
    await expect(page.getByRole("status").filter({ hasText: RESET_DONE_NOTICE })).toHaveText(
      RESET_DONE_NOTICE,
    );
    await expect(page.getByLabel("Email")).toHaveValue(email);

    // Mật khẩu mới vào được (không tự đăng nhập: phải gõ lại)
    await page.getByLabel("Mật khẩu", { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/");

    // Mật khẩu cũ báo lỗi (một lần sai duy nhất của cả spec, tránh chạm limiter đăng nhập)
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByText("Email hoặc mật khẩu không đúng")).toBeVisible();
  });

  test("TC-1097, TC-1098: 'Tôi đã có mã' không gọi API gửi mã; đặt lại thu hồi phiên ở thiết bị khác", async ({
    browser,
  }) => {
    const email = nextPoolEmail();
    // Hai thiết bị cùng đăng nhập (context riêng, chưa có cookie lúc đăng nhập)
    const device1 = await loginContext(browser, email);
    const device2 = await loginContext(browser, email);
    try {
      const page = await device1.newPage();
      const other = await device2.newPage();
      await other.goto("/account");
      await expect(other.getByRole("heading", { level: 1 })).toBeVisible();

      const forgotRequests: string[] = [];
      page.on("request", (request) => {
        if (request.url().includes("/api/auth/forgot-password")) forgotRequests.push(request.url());
      });

      // Người đã đăng nhập vẫn vào được trang (Q8)
      await page.goto("/forgot-password");
      await expect(page.getByRole("heading", { level: 1, name: "Quên mật khẩu" })).toBeVisible();
      await page.getByLabel("Email").fill(email);
      await page.getByRole("button", { name: "Tôi đã có mã" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Nhập mã xác nhận" })).toBeVisible();
      // Không vừa gửi mã nên "Gửi lại mã" bật ngay
      await expect(page.getByRole("button", { name: "Gửi lại mã", exact: true })).toBeEnabled();

      insertResetCode(email, KNOWN_CODE);
      await fillReset(page, KNOWN_CODE);
      await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      expect(forgotRequests).toEqual([]);

      // Cả hai thiết bị phải đăng nhập lại (AC-04.2, AC-05.5)
      await page.goto("/account");
      await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
      await other.goto("/account");
      await expect(other).toHaveURL(/\/login\?next=%2Faccount/);
    } finally {
      await device1.close();
      await device2.close();
    }
  });

  test("TC-1100: 'Gửi lại mã' bị khoá và đếm ngược 60 giây rồi mở", async ({ page }) => {
    const email = nextPoolEmail();
    await page.clock.install();
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Gửi mã" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Nhập mã xác nhận" })).toBeVisible();

    const resend = page.getByRole("button", { name: /^Gửi lại mã/ });
    await expect(resend).toBeDisabled();
    await expect(resend).toHaveText("Gửi lại mã sau 60 giây");
    await page.clock.runFor(30_000);
    await expect(resend).toHaveText("Gửi lại mã sau 30 giây");
    await page.clock.runFor(30_000);
    await expect(resend).toHaveText("Gửi lại mã");
    await expect(resend).toBeEnabled();
  });
});

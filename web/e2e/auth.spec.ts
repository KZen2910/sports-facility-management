import { expect, test } from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD } from "./env";

// Đăng nhập qua form (không dùng storageState): mỗi vai trò về đúng trang của mình.
test.describe("đăng nhập 3 vai trò", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  const cases = [
    { role: "khách", account: ACCOUNTS.customer, landing: "/" },
    { role: "nhân viên", account: ACCOUNTS.staff, landing: "/staff" },
    { role: "quản lý", account: ACCOUNTS.admin, landing: "/admin" },
  ] as const;

  for (const { role, account, landing } of cases) {
    test(`${role} đăng nhập đúng → ${landing}`, async ({ page }) => {
      await page.goto("/login");
      await page.getByLabel("Email").fill(account.email);
      await page.getByLabel("Mật khẩu", { exact: true }).fill(DEMO_PASSWORD);
      await page.getByRole("button", { name: "Đăng nhập" }).click();
      await expect(page).toHaveURL((url) => url.pathname === landing);
    });
  }

  test("sai mật khẩu → thông báo tiếng Việt, ở lại trang đăng nhập", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.customer.email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill("SaiMatKhau@1");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByText("Email hoặc mật khẩu không đúng")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("chưa đăng nhập vào /admin → chuyển về /login", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  });
});

import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { DEMO_PASSWORD } from "./env";

// Token MCP cá nhân ở /account/ai (mcp-server, TC-181..TC-186). API chạy MCP_ENABLED=true trên database
// _e2e (playwright.config.ts). Mỗi test đăng ký một khách MỚI (không đụng tài khoản demo, không chạm
// giới hạn 5 token, đổi mật khẩu không làm hỏng các test khác). TC-184 (tài khoản demo) không chạy ở
// đây vì E2E đặt DEMO_READONLY_EMAILS rỗng cho mọi test; được cover ở test component.

const ACCEPT = "application/json, text/event-stream";

async function newCustomer(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
  const email = `mcp-${randomUUID().slice(0, 8)}@e2e.local`;
  const response = await context.request.post("/api/auth/register", {
    data: {
      name: "Khách MCP",
      email,
      password: DEMO_PASSWORD,
      confirmPassword: DEMO_PASSWORD,
    },
  });
  expect(response.status(), "đăng ký khách mới").toBe(201);
  return context;
}

async function createTokenViaUi(page: Page, name: string): Promise<string> {
  await page.getByRole("button", { name: "Tạo token" }).first().click();
  await page.getByLabel("Tên token").fill(name);
  await page.getByRole("button", { name: "Tạo", exact: true }).click();
  const secret = (await page.getByTestId("mcp-secret").textContent()) ?? "";
  expect(secret).toMatch(/^sfm_pat_/);
  return secret;
}

async function listTools(page: Page, secret: string) {
  return page.request.post("/api/mcp", {
    headers: { Authorization: `Bearer ${secret}`, Accept: ACCEPT, Cookie: "" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
}

test.describe("token MCP ở /account", () => {
  test("TC-181, TC-182: tạo, dùng được, đóng thì mất, thu hồi thì bị từ chối ngay", async ({
    browser,
  }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    await page.goto("/account/ai");
    await expect(
      page.getByRole("heading", { level: 2, name: "Kết nối ứng dụng AI (MCP)" }),
    ).toBeVisible();
    await expect(page.getByText("Chưa có token nào")).toBeVisible();

    const secret = await createTokenViaUi(page, "Laptop E2E");
    await expect(page.getByText("Token chỉ hiện một lần.")).toBeVisible();

    const ok = await listTools(page, secret);
    expect(ok.status()).toBe(200);
    const body = (await ok.json()) as { result: { tools: unknown[] } };
    expect(body.result.tools).toHaveLength(5);

    await page.getByRole("button", { name: "Tôi đã lưu token" }).click();
    await expect(page.getByTestId("mcp-secret")).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Laptop E2E")).toBeVisible();
    expect(await page.content()).not.toContain(secret);

    await page.getByRole("button", { name: "Thu hồi token Laptop E2E" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Thu hồi" }).click();
    await expect(page.getByText("Chưa có token nào")).toBeVisible();
    expect((await listTools(page, secret)).status()).toBe(401);
    await context.close();
  });

  test("TC-183: đổi mật khẩu thu hồi mọi token", async ({ browser }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    // account-tabs: token ở tab Kết nối ứng dụng AI, đổi mật khẩu ở tab Đổi mật khẩu
    await page.goto("/account/password");
    await expect(page.getByText(/Đổi mật khẩu sẽ thu hồi mọi token MCP\./).first()).toBeVisible();
    await page.goto("/account/ai");
    const secret = await createTokenViaUi(page, "Trước khi đổi");
    await page.getByRole("button", { name: "Tôi đã lưu token" }).click();
    expect((await listTools(page, secret)).status()).toBe(200);

    await page.goto("/account/password");
    await page.getByLabel("Mật khẩu hiện tại").fill(DEMO_PASSWORD);
    await page.getByLabel("Mật khẩu mới", { exact: true }).fill("Matkhau2026");
    await page.getByLabel("Nhập lại mật khẩu mới").fill("Matkhau2026");
    await page.getByRole("button", { name: "Đổi mật khẩu", exact: true }).click();
    await expect(page.getByText("Đã đổi mật khẩu")).toBeVisible();

    expect((await listTools(page, secret)).status()).toBe(401);
    await page.goto("/account/ai");
    await expect(page.getByText("Chưa có token nào")).toBeVisible();
    await context.close();
  });

  test("TC-186: bàn phím mở hộp thoại bằng Enter, Esc đóng và trả focus", async ({ browser }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    await page.goto("/account/ai");
    const open = page.getByRole("button", { name: "Tạo token" }).first();
    await expect(open).toBeVisible();
    await open.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Tạo token MCP" })).toBeVisible();
    await expect(page.getByLabel("Tên token")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(open).toBeFocused();
    await context.close();
  });

  test("TC-185: 375px không cuộn ngang, nút đủ lớn, hộp thoại không tràn", async ({ browser }) => {
    const context = await newCustomer(browser);
    for (const name of ["Máy A", "Máy B", "Máy C"]) {
      const response = await context.request.post("/api/me/mcp-tokens", {
        data: { name, scope: "READ", expiresInDays: 30 },
      });
      expect(response.status()).toBe(201);
    }
    const page = await context.newPage();
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/account/ai");
    await expect(page.getByText("Máy C", { exact: true })).toBeVisible();
    const noHScroll = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(await noHScroll()).toBe(true);
    const revoke = await page.getByRole("button", { name: "Thu hồi token Máy A" }).boundingBox();
    expect(revoke?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByRole("button", { name: "Tạo token" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Tạo token MCP" });
    const box = await dialog.boundingBox();
    expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 375).toBe(true);
    expect(await noHScroll()).toBe(true);

    await page.getByLabel("Tên token").fill("Máy D");
    await page.getByRole("button", { name: "Tạo", exact: true }).click();
    const created = page.getByRole("dialog", { name: "Token đã tạo" });
    await expect(created).toBeVisible();
    const createdBox = await created.boundingBox();
    expect(
      (createdBox?.x ?? -1) >= 0 && (createdBox?.x ?? 0) + (createdBox?.width ?? 0) <= 375,
    ).toBe(true);
    expect(await noHScroll()).toBe(true);
    await context.close();
  });
});

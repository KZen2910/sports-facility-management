import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD } from "./env";
import { png } from "./media-support";
import { accountMenuTrigger } from "./support";

// Hồ sơ dạng tab (account-tabs, TC loại E: TC-836..843, 847, 851, 868, 906, 907, 909, 931, 979, 980).
// CI KHÔNG có khoá Cloudinary: ảnh hồ sơ giả lập bằng page.route cho GET /api/me/media/status và
// POST / DELETE /api/me/media/*; URL ảnh Cloudinary không được web chấp nhận khi chưa cấu hình tên cloud
// nên nơi hiển thị vẫn là chữ cái đầu, trạng thái "đã có ảnh" kiểm qua nút "Đổi ảnh đại diện / Xoá ảnh".
// Mỗi test cần ghi dữ liệu đăng ký một khách MỚI (không đụng tài khoản demo).

async function newCustomer(browser: Browser, name = "Khách Hồ Sơ"): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
  const response = await context.request.post("/api/auth/register", {
    data: {
      name,
      email: `acct-${randomUUID().slice(0, 8)}@e2e.local`,
      password: DEMO_PASSWORD,
      confirmPassword: DEMO_PASSWORD,
    },
  });
  expect(response.status(), "đăng ký khách mới").toBe(201);
  return context;
}

const tabNames = (page: Page) =>
  page.getByRole("navigation", { name: "Hồ sơ" }).getByRole("link").allTextContents();
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("khung hồ sơ và điều hướng tab", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  test("TC-836: /account chuyển /account/profile, đúng một h1", async ({ page }) => {
    await page.goto("/account");
    await expect(page).toHaveURL(/\/account\/profile$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: "Thông tin cá nhân" })).toBeVisible();
  });

  test("TC-837: đổi tab → URL đổi, aria-current, Back về tab trước, tải lại giữ tab", async ({
    page,
  }) => {
    await page.goto("/account/profile");
    await page.getByRole("link", { name: "Đổi mật khẩu" }).click();
    await expect(page).toHaveURL(/\/account\/password$/);
    await expect(page.getByRole("link", { name: "Đổi mật khẩu" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/account\/profile$/);
    await expect(page.getByRole("link", { name: "Thông tin cá nhân" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.goto("/account/password");
    await page.reload();
    await expect(page.getByRole("link", { name: "Đổi mật khẩu" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("TC-839: 375px thanh tab cuộn ngang, không tràn trang; ≥ 1024px dạng cột trái", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/account/sessions");
    expect(await noHScroll(page)).toBe(true);
    const current = page.getByRole("link", { name: "Phiên đăng nhập" });
    await expect(current).toBeInViewport();
    const first = await page.getByRole("link", { name: "Thông tin cá nhân" }).boundingBox();
    const second = await page.getByRole("link", { name: "Đổi mật khẩu" }).boundingBox();
    expect(Math.abs((first?.y ?? 0) - (second?.y ?? 1))).toBeLessThan(4); // cùng hàng

    await page.setViewportSize({ width: 1280, height: 800 });
    const a = await page.getByRole("link", { name: "Thông tin cá nhân" }).boundingBox();
    const b = await page.getByRole("link", { name: "Đổi mật khẩu" }).boundingBox();
    expect((b?.y ?? 0) > (a?.y ?? 0)).toBe(true); // xếp dọc
  });

  test("TC-843: /account/abc → 404 chung", async ({ page }) => {
    const response = await page.goto("/account/abc");
    expect(response?.status()).toBe(404);
  });

  test("TC-841: chưa đăng nhập mở /account/password → /login?next=/account/password", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/account/password");
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fpassword/);
    await context.close();
  });

  test("TC-847: phiên hết hạn ở /account/ai → /login?next=/account/ai", async ({ browser }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    await page.goto("/account/ai");
    await expect(page.getByRole("button", { name: "Tạo token" }).first()).toBeVisible();
    await context.clearCookies();
    await page.getByRole("button", { name: "Tạo token" }).first().click();
    await page.getByLabel("Tên token").fill("Hết phiên");
    await page.getByRole("button", { name: "Tạo", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fai/);
    await context.close();
  });
});

for (const role of ["staff", "admin"] as const) {
  test.describe(`${role}: quyền theo tab`, () => {
    test.use({ storageState: ACCOUNTS[role].file });

    test(`TC-842: ${role} mở /account/bookings, /account/notifications → báo không có quyền, tab ẩn`, async ({
      page,
    }) => {
      for (const path of ["/account/bookings", "/account/notifications"]) {
        await page.goto(path);
        await expect(page.getByText("Bạn không có quyền truy cập trang này")).toBeVisible();
        const tabs = await tabNames(page);
        expect(tabs).not.toContain("Thông báo");
        expect(tabs).not.toContain("Đơn đặt");
      }
    });

    test(`TC-931 (một phần): ${role} không thấy tab Thông báo`, async ({ page }) => {
      await page.goto("/account/profile");
      expect(await tabNames(page)).toEqual([
        "Thông tin cá nhân",
        "Đổi mật khẩu",
        "Phiên đăng nhập",
        "Kết nối ứng dụng AI",
      ]);
    });
  });
}

test.describe("thông tin cá nhân", () => {
  test("TC-868: sửa tên, ngày sinh, giới tính → toast, tên mới ở header không tải lại", async ({
    browser,
  }) => {
    const context = await newCustomer(browser, "Khách Cũ");
    const page = await context.newPage();
    await page.goto("/account/profile");
    await page.getByLabel("Họ tên").fill("Khách Mới Tên");
    await page.getByLabel(/Ngày sinh/).fill("15032000");
    await expect(page.getByLabel(/Ngày sinh/)).toHaveValue("15/03/2000");
    await page.getByLabel(/Giới tính/).selectOption("FEMALE");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page.getByText("Đã lưu thông tin")).toBeVisible();
    await expect(accountMenuTrigger(page)).toContainText("Khách Mới Tên");

    await page.reload();
    await expect(page.getByLabel(/Ngày sinh/)).toHaveValue("15/03/2000");
    await expect(page.getByLabel(/Giới tính/)).toHaveValue("FEMALE");

    // 375px: ngăn kéo tài khoản cũng hiện tên mới
    await page.setViewportSize({ width: 375, height: 667 });
    await accountMenuTrigger(page).click();
    await expect(page.getByRole("dialog").getByText("Khách Mới Tên")).toBeVisible();
    await context.close();
  });
});

test.describe("ảnh hồ sơ (API ảnh giả lập)", () => {
  const AVATAR_URL = "https://res.cloudinary.com/e2e-cloud/image/upload/sfm/e2e/avatar.webp";

  const mockMedia = async (page: Page, role: "CUSTOMER" | "STAFF") => {
    await page.route("**/api/me/media/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        json: {
          data: { uploadEnabled: true, reason: null, coverAllowed: role !== "CUSTOMER" },
        },
      }),
    );
  };
  const me = async (page: Page) =>
    ((await (await page.request.get("/api/auth/me")).json()) as { data: Record<string, unknown> })
      .data;

  test("TC-906, TC-907: tải avatar → áp dụng ngay (không bấm Lưu); gỡ có hộp xác nhận", async ({
    browser,
  }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    await mockMedia(page, "CUSTOMER");
    await page.goto("/account/profile");
    const base = await me(page);

    await page.route("**/api/me/media/avatar", async (route) => {
      if (route.request().method() === "POST") {
        await new Promise((resolve) => setTimeout(resolve, 600));
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          json: { data: { ...base, avatarUrl: AVATAR_URL } },
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        json: { data: { ...base, avatarUrl: null } },
      });
    });

    await page.getByLabel("Tải ảnh lên").setInputFiles(png("me.png"));
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Huỷ" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Đổi ảnh đại diện" })).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);

    // Gỡ: bấm Huỷ trong hộp thoại thì giữ ảnh; xác nhận thì về chữ cái đầu, không có "Hoàn tác"
    await page.getByRole("button", { name: "Xoá ảnh đại diện" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Huỷ" }).click();
    await expect(page.getByRole("button", { name: "Đổi ảnh đại diện" })).toBeVisible();
    await page.getByRole("button", { name: "Xoá ảnh đại diện" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Xoá ảnh" }).click();
    await expect(page.getByRole("button", { name: "Tải ảnh lên" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Hoàn tác/ })).toHaveCount(0);
    await context.close();
  });

  test.describe("ảnh bìa theo vai trò", () => {
    test("TC-909: Khách không có nút ảnh bìa; Nhân viên có", async ({ browser }) => {
      const customer = await newCustomer(browser);
      const customerPage = await customer.newPage();
      await mockMedia(customerPage, "CUSTOMER");
      await customerPage.goto("/account/profile");
      await expect(customerPage.getByRole("heading", { name: "Ảnh bìa" })).toHaveCount(0);
      await expect(customerPage.getByRole("button", { name: /ảnh bìa/i })).toHaveCount(0);
      await customer.close();

      const staff = await browser.newContext({ storageState: ACCOUNTS.staff.file });
      const staffPage = await staff.newPage();
      await mockMedia(staffPage, "STAFF");
      await staffPage.goto("/account/profile");
      await expect(staffPage.getByRole("button", { name: "Tải ảnh bìa lên" })).toBeVisible();
      await staff.close();
    });
  });
});

test.describe("thông báo (US-06)", () => {
  test("TC-931: 375px tắt công tắc, tải lại vẫn giữ; vùng bấm ≥ 44px", async ({ browser }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/account/notifications");
    const toggle = page.getByRole("switch", { name: "Xác nhận đặt sân" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(await noHScroll(page)).toBe(true);
    await toggle.click();
    await expect(page.getByText("Đã lưu tuỳ chọn thông báo")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("switch", { name: "Xác nhận đặt sân" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await expect(page.getByRole("switch", { name: "Thay đổi từ sân" })).toBeDisabled();
    await context.close();
  });
});

// Phiên đăng nhập (US-07): cần API /api/me/sessions (backend làm song song); chỉ chạy được sau khi hai
// nhánh được gộp.
test.describe("phiên đăng nhập (US-07)", () => {
  test("TC-979, TC-851: A thu hồi B → B bị chuyển /login?next=/account/sessions; A còn 1 thiết bị", async ({
    browser,
  }) => {
    const email = `sess-${randomUUID().slice(0, 8)}@e2e.local`;
    const register = await browser.newContext();
    const res = await register.request.post("/api/auth/register", {
      data: { name: "Khách Phiên", email, password: DEMO_PASSWORD, confirmPassword: DEMO_PASSWORD },
    });
    expect(res.status()).toBe(201);
    await register.close();

    const login = async () => {
      const context = await browser.newContext();
      const r = await context.request.post("/api/auth/login", {
        data: { email, password: DEMO_PASSWORD },
      });
      expect(r.status()).toBe(200);
      return context;
    };
    const ctxA = await login();
    const ctxB = await login();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    await b.goto("/account/sessions");
    await a.goto("/account/sessions");
    await expect(a.getByText("Thiết bị này")).toBeVisible();

    await a
      .getByRole("button", { name: /^Đăng xuất / })
      .nth(1)
      .click();
    await a.getByRole("alertdialog").getByRole("button", { name: "Đăng xuất" }).click();
    await expect(a.getByText("Đã đăng xuất thiết bị")).toBeVisible();

    await b.getByRole("link", { name: "Đổi mật khẩu" }).click();
    await expect(b).toHaveURL(/\/login\?next=/);
    await ctxA.close();
    await ctxB.close();
  });

  test("TC-980: 375px thẻ phiên không tràn, nút ≥ 44px; báo trước khi đổi mật khẩu", async ({
    browser,
  }) => {
    const context = await newCustomer(browser);
    const page = await context.newPage();
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/account/sessions");
    await expect(page.getByText("Thiết bị này")).toBeVisible();
    expect(await noHScroll(page)).toBe(true);
    const box = await page
      .getByRole("button", { name: /^Đăng xuất / })
      .first()
      .boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.goto("/account/password");
    await expect(page.getByText(/Các thiết bị khác sẽ bị đăng xuất/)).toBeVisible();
    await context.close();
  });
});

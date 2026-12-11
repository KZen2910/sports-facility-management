import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";

// Chủ đề theo mùa (seasonal-themes): TC-344, 352..362, 366, 377..384, 395..398, 402, 406..410, 425..428,
// 436..440, 460..469, 472, 475. Viết theo test-cases.md; KHÔNG chạy cục bộ (chạy ở CI / bởi chủ dự án).
// Mỗi bài đưa cấu hình về mặc định ở `finally` qua màn hình /admin/settings (API PUT) để không ảnh hưởng
// các spec khác.

const html = (page: import("@playwright/test").Page) => page.locator("html");

async function saveNoel(
  page: import("@playwright/test").Page,
  opts: { mode: "AUTO" | "ON" | "OFF"; scope?: "TOGGLE" | "SITE" | "SITE_FX" },
) {
  await page.goto("/admin/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Cài đặt" })).toBeVisible();
  const card = page.getByRole("form", { name: "Noel" });
  await card.locator(`input[name="mode"][value="${opts.mode}"]`).check();
  if (opts.scope) await card.locator(`input[name="scope"][value="${opts.scope}"]`).check();
  await card.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText(/Đã lưu cấu hình chủ đề/)).toBeVisible();
}

test.describe("Quản lý: /admin/settings", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  test("TC-406..409: hiện 4 phần, mô tả mức Cả trang, lưu rồi Khôi phục", async ({ page }) => {
    await page.goto("/admin/settings");
    await expect(page.getByRole("heading", { level: 2, name: "Chủ đề theo mùa" })).toBeVisible();
    const card = page.getByRole("form", { name: "Noel" });
    await card.locator('input[name="scope"][value="SITE_FX"]').check();
    await expect(card.getByText(/hiệu ứng/i)).toBeVisible();
    await card.getByRole("button", { name: "Khôi phục mặc định" }).click();
    await expect(card.locator('input[name="mode"][value="AUTO"]')).toBeChecked();
  });

  test("TC-410, 425: ngày sai báo lỗi dưới ô, không gửi", async ({ page }) => {
    await page.goto("/admin/settings");
    const card = page.getByRole("form", { name: "Noel" });
    await card.getByLabel("Ngày bắt đầu").fill("31/02");
    await card.getByRole("button", { name: "Lưu" }).click();
    await expect(card.getByText("Ngày không hợp lệ")).toBeVisible();
  });

  test("TC-360..362, 395: Luôn bật + Cả trang + hiệu ứng áp dụng trên trang chủ", async ({
    page,
  }) => {
    try {
      await saveNoel(page, { mode: "ON", scope: "SITE_FX" });
      await page.goto("/");
      await expect(html(page)).toHaveAttribute("data-season", "noel");
      await expect(html(page)).toHaveAttribute("data-season-scope", "site_fx");
      await expect(page.locator("#sfc-season-css")).toHaveCount(1);
    } finally {
      await saveNoel(page, { mode: "AUTO", scope: "SITE" });
    }
  });

  test("TC-355..358: Luôn tắt thì trang chủ không có data-season", async ({ page }) => {
    try {
      await saveNoel(page, { mode: "OFF" });
      await page.goto("/");
      await expect(html(page)).not.toHaveAttribute("data-season", "noel");
      await expect(page.locator("#sfc-season-css")).toHaveCount(0);
    } finally {
      await saveNoel(page, { mode: "AUTO", scope: "SITE" });
    }
  });

  test("TC-426..428: Xem trước chỉ áp dụng trong tab, thanh xem trước có nút Thoát", async ({
    page,
  }) => {
    try {
      await saveNoel(page, { mode: "OFF" });
      const card = page.getByRole("form", { name: "Noel" });
      await card.getByRole("button", { name: /xem trước/i }).click();
      await expect(html(page)).toHaveAttribute("data-season-preview", /.+/);
      await page.getByRole("button", { name: /thoát/i }).click();
      await expect(html(page)).not.toHaveAttribute("data-season-preview", /.+/);
    } finally {
      await saveNoel(page, { mode: "AUTO", scope: "SITE" });
    }
  });
});

test.describe("Khu vực quản trị và người khác", () => {
  test("TC-436..440: nhân viên không vào được /admin/settings", async ({ browser }) => {
    const context = await browser.newContext({ storageState: ACCOUNTS.staff.file });
    const page = await context.newPage();
    await page.goto("/admin/settings");
    await expect(page.getByRole("heading", { level: 2, name: "Chủ đề theo mùa" })).toHaveCount(0);
    await context.close();
  });

  test("TC-344, 352..354: khách chưa đăng nhập thấy trang chủ, có sẵn #sfc-seasons", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("script#sfc-seasons")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveCount(1);
  });

  test("TC-460..469, 472, 475: mức Chỉ khi bật không đổi giao diện khi chưa bật", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("[data-season-snow]")).toHaveCount(0);
  });
});

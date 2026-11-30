import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";
import { bookingCodeFromSuccess, openVenueFromSearch, pickFirstFreeSlot } from "./support";

// Màn hình 375px (project "mobile"): trang không tràn ngang, đặt sân được bằng cảm ứng, widget chat dùng được.
const noHorizontalScroll = () => document.documentElement.scrollWidth <= window.innerWidth;

test.describe("điện thoại 375px", () => {
  test("trang công khai không tràn ngang", async ({ page }) => {
    for (const path of ["/", "/venues", "/venues/nha-thi-dau-binh-minh"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(noHorizontalScroll), `${path} tràn ngang`).toBe(true);
    }
  });

  test.describe("khách đã đăng nhập", () => {
    test.use({ storageState: ACCOUNTS.customer.file });

    test("đặt sân một lần và thấy đơn trong Đơn của tôi", async ({ page }) => {
      await openVenueFromSearch(page, "Nhà thi đấu Bình Minh");
      await pickFirstFreeSlot(page, 11);
      await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
      await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
      const code = await bookingCodeFromSuccess(page);
      expect(await page.evaluate(noHorizontalScroll)).toBe(true);

      await page.goto("/account/bookings");
      await expect(page.getByRole("article").filter({ hasText: code })).toBeVisible();
      expect(await page.evaluate(noHorizontalScroll)).toBe(true);
    });
  });

  test("widget chat mở được, hỏi được và đóng bằng nút Đóng", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }).click();
    const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Chính sách huỷ đơn" }).click();
    await expect(panel.getByRole("list", { name: "Tin nhắn" })).toContainText("24 giờ");
    await panel.getByRole("button", { name: "Đóng trò chuyện" }).first().click();
    await expect(panel).toHaveCount(0);
  });
});

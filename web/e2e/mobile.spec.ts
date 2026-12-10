import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";
import {
  bookingCodeFromSuccess,
  ensureOpenCustomerChat,
  openVenueFromSearch,
  pickFirstFreeSlot,
} from "./support";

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

// Chat với nhân viên (live-chat TC-267): ở 375px Hộp thư là HAI màn riêng có nút quay lại, không tràn ngang.
test.describe("Hộp thư ở 375px", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  test("danh sách → bấm một cuộc → chỉ còn nội dung cuộc, 'Về Hộp thư' quay lại danh sách", async ({
    page,
  }, testInfo) => {
    // Tự tạo cuộc đang mở (không phụ thuộc seed hay thứ tự test)
    await ensureOpenCustomerChat(testInfo.project.use.baseURL, ACCOUNTS.customer.file);
    await page.goto("/staff/inbox");
    await expect(page.getByRole("heading", { level: 1, name: "Hộp thư" })).toBeVisible();
    const list = page.getByRole("complementary", { name: "Danh sách cuộc trò chuyện" });
    const detail = page.getByRole("region", { name: "Cuộc trò chuyện" });
    await expect(list.getByRole("link").first()).toBeVisible();
    await expect(detail).toBeHidden();
    expect(await page.evaluate(noHorizontalScroll)).toBe(true);

    await list.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/staff\/inbox\/\d+$/);
    await expect(detail).toBeVisible();
    await expect(list).toBeHidden();
    await expect(page.getByRole("link", { name: "Về Hộp thư" })).toBeVisible();
    expect(await page.evaluate(noHorizontalScroll)).toBe(true);

    await page.getByRole("link", { name: "Về Hộp thư" }).click();
    await expect(page).toHaveURL(/\/staff\/inbox$/);
    await expect(list).toBeVisible();
  });
});

// Tìm nhanh ở 375px (ux-power TC-186, AC-01.7): nút kính lúp ≥ 44px mở khung toàn màn hình, dùng được bằng
// cảm ứng (chạm nút kết quả, chạm nút Đóng), không tràn ngang.
test.describe("Tìm nhanh ở 375px", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  test("TC-186: chạm kính lúp → khung toàn màn hình; chạm một trang → điều hướng; chạm Đóng → đóng", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const button = page.getByRole("button", { name: "Tìm nhanh", exact: true });
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await button.tap();
    const dialog = page.getByRole("dialog", { name: "Tìm nhanh", exact: true });
    await expect(dialog).toBeVisible();
    // Khung mở bằng hiệu ứng zoom (scale 95% → 100%): đo giữa chừng ra 374px. Chờ hiệu ứng xong rồi mới so.
    await expect
      .poll(async () => {
        const size = await dialog.boundingBox();
        return [Math.round(size?.width ?? 0), Math.round(size?.height ?? 0)];
      })
      .toEqual([375, 667]);
    expect(await page.evaluate(noHorizontalScroll)).toBe(true);

    await dialog.getByRole("button", { name: "Đóng", exact: true }).tap();
    await expect(dialog).toHaveCount(0);

    await button.tap();
    await dialog.getByRole("combobox", { name: "Tìm nhanh", exact: true }).fill("bang gia");
    await dialog.getByRole("option", { name: "Bảng giá", exact: true }).tap();
    await expect(page).toHaveURL(/\/admin\/pricing$/);
  });
});

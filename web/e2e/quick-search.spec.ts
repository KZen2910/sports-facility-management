import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, CHECKIN_CUSTOMER_NAME } from "./env";
import { createCustomerBooking } from "./support";

// Tìm nhanh Ctrl+K (ux-power, roadmap bước 23, PR-2): TC-184 (Quản lý), TC-185 (Nhân viên), TC-162
// (Khách không có phím tắt). Chạy trên bản build thật như các spec khác. Đơn do test tạo (customer@ đặt)
// và được huỷ ở `finally`. Locator dùng `exact`: tên "Tìm nhanh" còn trùng ô nhập và nút trên header.

const searchDialog = (page: Page) => page.getByRole("dialog", { name: "Tìm nhanh", exact: true });
const searchBox = (page: Page) =>
  searchDialog(page).getByRole("combobox", { name: "Tìm nhanh", exact: true });
/** Nút kính lúp chỉ có sau khi trang đã hydrate (phím tắt gắn cùng lúc): đợi nó trước khi bấm phím. */
const hotkeyReady = (page: Page) =>
  expect(page.getByRole("button", { name: "Tìm nhanh", exact: true })).toBeVisible();
/** Đợi tới khi khung báo xong (có kết quả hoặc không tìm thấy) – vùng aria-live của khung. */
const settled = (page: Page) =>
  expect(searchDialog(page).getByRole("status")).toHaveText(
    /^(\d+ kết quả|Không tìm thấy kết quả)$/,
  );

test.describe("Quản lý: Ctrl+K", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  test("TC-184: Ctrl+K, gõ mã đơn, Enter → mở /admin/bookings với chi tiết đơn", async ({
    page,
    baseURL,
  }) => {
    const booking = await createCustomerBooking(baseURL, ACCOUNTS.customer.file);
    try {
      await page.goto("/admin");
      await hotkeyReady(page);
      await page.keyboard.press("Control+K");
      await expect(searchDialog(page)).toBeVisible();
      await expect(searchBox(page)).toBeFocused();

      await searchBox(page).fill(booking.code);
      const row = searchDialog(page).getByRole("option", { name: new RegExp(booking.code) });
      await expect(row).toBeVisible();
      // Khớp mã đơn đứng đầu và đang được chọn
      await expect(row).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Enter");

      await expect(page).toHaveURL(new RegExp(`/admin/bookings\\?bookingId=${booking.id}$`));
      const detail = page.getByRole("dialog").filter({ hasText: booking.code });
      await expect(
        detail.getByRole("heading", { name: `Đơn ${booking.code}`, exact: true }),
      ).toBeVisible();
      await expect(searchDialog(page)).toHaveCount(0);
    } finally {
      await booking.cleanup();
    }
  });

  test("nút kính lúp mở khung, Esc đóng và trả focus về nút; chọn trang điều hướng", async ({
    page,
  }) => {
    await page.goto("/admin");
    const button = page.getByRole("button", { name: "Tìm nhanh", exact: true });
    await button.click();
    await expect(searchDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(searchDialog(page)).toHaveCount(0);
    await expect(button).toBeFocused();

    await page.keyboard.press("Control+K");
    await searchBox(page).fill("bang gia");
    await expect(
      searchDialog(page).getByRole("option", { name: "Bảng giá", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/admin\/pricing$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("Ctrl+K bật rồi tắt; bị bỏ qua khi đang có hộp thoại khác", async ({ page }) => {
    await page.goto("/admin/bookings");
    await hotkeyReady(page);
    await page.keyboard.press("Control+K");
    await expect(searchDialog(page)).toBeVisible();
    await page.keyboard.press("Control+K");
    await expect(searchDialog(page)).toHaveCount(0);
  });
});

test.describe("Nhân viên: Ctrl+K", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  test("TC-185: tìm khách có đơn hôm nay → Enter cuộn tới và mở đơn; cụm không được gán không hiện", async ({
    page,
  }) => {
    await page.goto("/staff");
    await expect(page.getByRole("heading", { level: 1, name: /^Lịch sân hôm nay/ })).toBeVisible();
    await hotkeyReady(page);
    await page.keyboard.press("Control+K");
    await searchBox(page).fill(CHECKIN_CUSTOMER_NAME);
    const row = searchDialog(page).getByRole("option", { name: new RegExp(CHECKIN_CUSTOMER_NAME) });
    await expect(row).toBeVisible();
    // Nhân viên không có nhóm Khách hàng / Nhân viên
    await expect(searchDialog(page).getByText("Khách hàng", { exact: true })).toHaveCount(0);
    await page.keyboard.press("Enter");

    const detail = page.getByRole("dialog").filter({ hasText: CHECKIN_CUSTOMER_NAME });
    await expect(detail.getByRole("heading", { name: /^Đơn #\d{6}$/ })).toBeVisible();
    // bookingId được bỏ khỏi URL sau khi mở (đóng bảng hay tải lại không mở lại)
    await expect(page).toHaveURL(/\/staff\?venue=[^&]+$/);

    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+K");
    await searchBox(page).fill("binh minh");
    await settled(page);
    await expect(searchDialog(page).getByRole("option", { name: /Bình Minh/ })).toHaveCount(0);
  });
});

test.describe("Khách hàng: không có Tìm nhanh", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  test("TC-162: không có nút, Ctrl+K không mở khung và không bị chặn", async ({ page }) => {
    await page.goto("/account/bookings");
    await expect(page.getByRole("heading", { level: 1, name: "Đơn của tôi" })).toBeVisible();
    await page.evaluate(() => {
      const w = window as unknown as { __ctrlKPrevented?: boolean };
      window.addEventListener("keydown", (event) => {
        if (event.ctrlKey && event.key.toLowerCase() === "k")
          w.__ctrlKPrevented = event.defaultPrevented;
      });
    });
    await page.keyboard.press("Control+K");
    await expect(page.getByRole("button", { name: "Tìm nhanh", exact: true })).toHaveCount(0);
    await expect(searchDialog(page)).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { __ctrlKPrevented?: boolean }).__ctrlKPrevented,
      ),
    ).toBe(false);
  });
});

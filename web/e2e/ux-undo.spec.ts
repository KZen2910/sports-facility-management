import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS } from "./env";
import { createCustomerBooking } from "./support";

// Huỷ đơn rồi Hoàn tác trong toast (ux-power, roadmap bước 23, PR-1, TC-130, TC-132). Chạy trên bản
// build thật như các spec khác. Đơn do test tạo (customer@ đặt) và được HUỶ ở `finally`: customer@ chỉ có
// tối đa 10 đơn sắp tới. Ngày / giờ chọn động nên chạy lại lúc nào cũng được.

const frontToast = (page: Page) => page.locator('[data-sonner-toast][data-front="true"]');

const VIEWPORTS = [
  { label: "375px", viewport: { width: 375, height: 667 } },
  { label: "desktop", viewport: { width: 1280, height: 800 } },
] as const;

for (const { label, viewport } of VIEWPORTS) {
  test.describe(`Quản lý huỷ hộ rồi hoàn tác (${label})`, () => {
    test.use({ storageState: ACCOUNTS.admin.file, viewport });

    test("TC-130: huỷ → toast Hoàn tác → đơn về 'Đã xác nhận'; lịch sử có dòng Huỷ và Hoàn tác huỷ", async ({
      page,
      baseURL,
    }) => {
      const booking = await createCustomerBooking(baseURL, ACCOUNTS.customer.file);
      try {
        await page.goto(`/admin/bookings?bookingId=${booking.id}`);
        // Bảng chi tiết (Sheet = role dialog): chờ nội dung của đúng đơn
        const detail = page.getByRole("dialog");
        await expect(detail.getByRole("heading", { name: `Đơn ${booking.code}` })).toBeVisible();
        await expect(detail).toContainText(/Đã xác nhận|Chờ xác nhận/);
        const before = /Chờ xác nhận/.test((await detail.textContent()) ?? "")
          ? "Chờ xác nhận"
          : "Đã xác nhận";

        // Hộp xác nhận + lý do vẫn còn (Q10)
        await detail.getByRole("button", { name: "Huỷ đơn", exact: true }).click();
        const confirm = page.getByRole("alertdialog");
        await confirm.getByLabel("Lý do huỷ").fill("E2E: huỷ thử rồi hoàn tác");
        await confirm.getByRole("button", { name: "Huỷ đơn", exact: true }).click();

        const toast = frontToast(page);
        await expect(toast).toContainText(`Đã huỷ đơn ${booking.code}`);
        await expect(detail).toContainText("Đã huỷ");
        await expect(detail.getByRole("listitem").filter({ hasText: /^Huỷ lúc/ })).toHaveCount(1);

        // Bấm nút trên toast khi bảng chi tiết còn mở: bảng không đóng
        await toast.getByRole("button", { name: "Hoàn tác" }).click();
        await expect(frontToast(page)).toContainText(`Đã hoàn tác huỷ đơn ${booking.code}`);
        await expect(detail).toBeVisible();
        await expect(detail).toContainText(before);
        await expect(
          detail.getByRole("listitem").filter({ hasText: /^Hoàn tác huỷ lúc/ }),
        ).toHaveCount(1);
        await expect(detail.getByRole("listitem").filter({ hasText: /^Huỷ lúc/ })).toHaveCount(1);
      } finally {
        await booking.cleanup();
      }
    });
  });
}

/** Tìm thẻ đơn trong "Sắp tới" của khách (có thể nằm ở trang 2 nếu khách có nhiều đơn). */
async function openUpcomingCard(page: Page, code: string) {
  for (let p = 1; p <= 3; p += 1) {
    await page.goto(`/account/bookings?tab=upcoming&page=${p}`);
    await expect(page.getByRole("heading", { level: 1, name: "Đơn của tôi" })).toBeVisible();
    await expect(page.getByText(/^\d+ đơn$/)).toBeVisible();
    const card = page.locator("article").filter({ hasText: code });
    if ((await card.count()) > 0) return card;
  }
  throw new Error(`Không thấy đơn ${code} trong 3 trang đầu của tab Sắp tới`);
}

for (const { label, viewport } of VIEWPORTS) {
  test.describe(`khách huỷ rồi hoàn tác (${label})`, () => {
    test.use({ storageState: ACCOUNTS.customer.file, viewport });

    test("TC-132: huỷ → thẻ rời 'Sắp tới' ngay → Hoàn tác → thẻ quay lại, tổng số khôi phục", async ({
      page,
      baseURL,
    }) => {
      const booking = await createCustomerBooking(baseURL, ACCOUNTS.customer.file, 5);
      try {
        const card = await openUpcomingCard(page, booking.code);
        const total = page.getByText(/^\d+ đơn$/);
        const totalBefore = Number(/\d+/.exec((await total.textContent()) ?? "")?.[0]);

        await card.getByRole("button", { name: `Huỷ đơn ${booking.code}` }).click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: "Huỷ đơn", exact: true })
          .click();

        const toast = frontToast(page);
        await expect(toast).toContainText(`Đã huỷ đơn ${booking.code}`);
        await expect(page.locator("article").filter({ hasText: booking.code })).toHaveCount(0);
        await expect(total).toHaveText(`${totalBefore - 1} đơn`);

        await toast.getByRole("button", { name: "Hoàn tác" }).click();
        await expect(frontToast(page)).toContainText(`Đã hoàn tác huỷ đơn ${booking.code}`);
        await expect(page.locator("article").filter({ hasText: booking.code })).toHaveCount(1);
        await expect(total).toHaveText(`${totalBefore} đơn`);
      } finally {
        await booking.cleanup();
      }
    });
  });
}

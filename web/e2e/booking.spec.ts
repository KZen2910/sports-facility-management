import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "./env";
import {
  bookingCodeFromSuccess,
  openVenueFromSearch,
  pickFirstFreeSlot,
  pickRecurringStartAllFree,
} from "./support";

// Khách: tìm sân → chi tiết cụm → chọn giờ trống → đặt → thấy ở Đơn của tôi → huỷ; đặt định kỳ.
// Dùng cụm "Nhà thi đấu Bình Minh": dữ liệu mẫu không có đơn / chuỗi của khách demo ở cụm này.
const VENUE = "Nhà thi đấu Bình Minh";

test.describe("khách đặt sân", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  test("tìm sân, đặt một lần, thấy ở Đơn của tôi rồi huỷ đơn", async ({ page }) => {
    await openVenueFromSearch(page, VENUE);
    await pickFirstFreeSlot(page, 9);

    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    const code = await bookingCodeFromSuccess(page);

    await page.getByRole("link", { name: "Xem đơn của tôi" }).click();
    const card = page.getByRole("article").filter({ hasText: code });
    await expect(card).toContainText("Đã xác nhận");
    await expect(card).toContainText(VENUE);

    await card.getByRole("button", { name: `Huỷ đơn ${code}` }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Huỷ đơn" }).click();
    await expect(page.getByText(`Đã huỷ đơn ${code}`)).toBeVisible();
    await expect(card).toHaveCount(0);

    await page.getByRole("link", { name: "Đã huỷ" }).click();
    await expect(page.getByRole("article").filter({ hasText: code })).toContainText("Đã huỷ");
  });

  test("đặt định kỳ 2 tuần, mỗi buổi có nhãn Định kỳ ở Đơn của tôi", async ({ page }) => {
    await openVenueFromSearch(page, VENUE);
    await pickFirstFreeSlot(page, 10);

    await page.getByRole("radio", { name: "Định kỳ hằng tuần" }).click();
    await page.getByLabel("Số tuần").selectOption({ label: "2 tuần" });
    await pickRecurringStartAllFree(page, 2);
    await page.getByRole("button", { name: "Xác nhận đặt 2 buổi" }).click();

    await expect(page.getByRole("heading", { name: "Đặt chuỗi định kỳ thành công" })).toBeVisible();
    await expect(page.getByText(/^Buổi [12] · /)).toHaveCount(2);

    await page.getByRole("link", { name: "Xem đơn của tôi" }).click();
    const series = page
      .getByRole("article")
      .filter({ hasText: "Định kỳ" })
      .filter({ hasText: VENUE });
    await expect(series).toHaveCount(2);
    await expect(series.first()).toContainText("Buổi 1/2");
    await expect(series.last()).toContainText("Buổi 2/2");
  });
});

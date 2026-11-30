import { expect, test } from "@playwright/test";
import { ACCOUNTS, CHECKIN_CUSTOMER_NAME } from "./env";

// Nhân viên check-in một đơn trong cửa sổ check-in. Đơn này do api/scripts/e2e-prepare.ts tạo thẳng
// trong database (đang diễn ra, của khách "Khách Kiểm Thử E2E") nên test chạy được vào mọi giờ trong
// ngày, không phụ thuộc giờ chạy seed như đơn mẫu của demo.
test.describe("nhân viên check-in", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  test("mở đơn trên lịch rồi check-in đơn đang trong cửa sổ check-in", async ({ page }) => {
    await page.goto("/staff");
    await expect(page.getByRole("heading", { level: 1, name: /^Lịch sân hôm nay/ })).toBeVisible();
    await page.getByLabel("Cụm sân").selectOption({ label: "CLB Pickleball Sao Mai" });

    const block = page.getByRole("button", { name: new RegExp(CHECKIN_CUSTOMER_NAME) });
    await expect(block).toContainText("Đến giờ check-in");
    await block.click();

    // Bảng chi tiết đơn → nút Check-in → hộp xác nhận
    await page.getByRole("dialog").getByRole("button", { name: "Check-in", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Check-in", exact: true })
      .click();

    await expect(page.getByText(/^Đã check-in đơn #\d+/)).toBeVisible();
    // Bảng chi tiết vẫn mở và đã đổi sang "Đã nhận sân"; đóng bằng Esc thì khối trên lịch cũng đổi
    await expect(page.getByRole("dialog")).toContainText("Đã nhận sân lúc");
    await page.keyboard.press("Escape");
    await expect(block).toContainText("Đã nhận sân");
  });
});

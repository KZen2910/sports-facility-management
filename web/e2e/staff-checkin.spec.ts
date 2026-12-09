import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, CHECKIN_CUSTOMER_NAME } from "./env";

// Nhân viên check-in một đơn trong cửa sổ check-in. Đơn này do api/scripts/e2e-prepare.ts tạo thẳng
// trong database (đang diễn ra, của khách "Khách Kiểm Thử E2E") nên test chạy được vào mọi giờ trong
// ngày, không phụ thuộc giờ chạy seed như đơn mẫu của demo.
const frontToast = (page: Page) => page.locator('[data-sonner-toast][data-front="true"]');

test.describe("nhân viên check-in", () => {
  test.use({ storageState: ACCOUNTS.staff.file });

  // ux-power TC-131 (AC-04.1, AC-04.2): check-in rồi Hoàn tác trong toast. Chạy TRƯỚC test bên dưới và
  // trả đơn về "Đã xác nhận" (kể cả khi test lỗi giữa chừng) để test sau vẫn check-in được.
  test("TC-131: check-in rồi Hoàn tác: khối đổi và khôi phục, Đã nhận sân x/y đúng", async ({
    page,
  }) => {
    const done: { bookingId: number | null; eventId: number | null; undone: boolean } = {
      bookingId: null,
      eventId: null,
      undone: false,
    };
    // Đọc eventId từ response check-in (page.route + route.fetch) để dọn dẹp được khi test lỗi
    await page.route(/\/api\/staff\/bookings\/\d+\/check-in$/, async (route) => {
      const response = await route.fetch();
      if (response.ok()) {
        const body = (await response.json()) as { data: { id: number; undo: { eventId: number } } };
        done.bookingId = body.data.id;
        done.eventId = body.data.undo.eventId;
      }
      await route.fulfill({ response });
    });
    try {
      await page.goto("/staff");
      await expect(
        page.getByRole("heading", { level: 1, name: /^Lịch sân hôm nay/ }),
      ).toBeVisible();
      await page.getByLabel("Cụm sân").selectOption({ label: "CLB Pickleball Sao Mai" });

      const summary = page.getByText(/đơn · Đã nhận sân \d+\/\d+/);
      const checkedOf = async () =>
        Number(/Đã nhận sân (\d+)\//.exec((await summary.textContent()) ?? "")?.[1]);
      const before = await checkedOf();

      const block = page.getByRole("button", { name: new RegExp(CHECKIN_CUSTOMER_NAME) });
      await expect(block).toContainText("Đến giờ check-in");
      await block.click();
      const detail = page.getByRole("dialog");
      await detail.getByRole("button", { name: "Check-in", exact: true }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Check-in", exact: true })
        .click();

      const toast = frontToast(page);
      await expect(toast).toContainText(
        new RegExp(String.raw`Đã check-in đơn #\d+ – ${CHECKIN_CUSTOMER_NAME}`),
      );
      await expect(detail).toContainText("Đã nhận sân lúc");
      await expect.poll(checkedOf).toBe(before + 1);

      // Bấm nút trên toast khi bảng chi tiết còn mở: bảng không đóng, nút Check-in quay lại
      await toast.getByRole("button", { name: "Hoàn tác" }).click();
      await expect(frontToast(page)).toContainText(/Đã hoàn tác check-in đơn #\d+/);
      done.undone = true;
      await expect(detail.getByRole("button", { name: "Check-in", exact: true })).toBeVisible();
      await expect.poll(checkedOf).toBe(before);
      await page.keyboard.press("Escape");
      await expect(block).toContainText("Đến giờ check-in");
    } finally {
      if (!done.undone && done.bookingId !== null && done.eventId !== null) {
        const res = await page.request.post(`/api/staff/bookings/${done.bookingId}/check-in/undo`, {
          data: { eventId: done.eventId },
        });
        // Quá 30 giây thì không hoàn tác được nữa: ghi nhận nhưng không che lỗi gốc của test
        expect.soft([200, 422], "hoàn tác check-in khi dọn dẹp").toContain(res.status());
      }
    }
  });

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

    // Câu "Đã check-in đơn #…" có cả trên toast và trong nút Hoàn tác của bảng chi tiết (TB-2) → đọc toast
    await expect(frontToast(page)).toContainText(/Đã check-in đơn #\d+/);
    // Bảng chi tiết vẫn mở và đã đổi sang "Đã nhận sân"; đóng bằng Esc thì khối trên lịch cũng đổi
    await expect(page.getByRole("dialog")).toContainText("Đã nhận sân lúc");
    // Check-in lạc quan: bảng đã đổi sang "Đã nhận sân" ngay khi bấm xác nhận, trước khi hộp xác nhận
    // đóng xong. Hộp đang chạy hiệu ứng đóng vẫn là lớp trên cùng của Radix và nuốt phím Esc (bảng
    // chi tiết không đóng) nên phải đợi hộp xác nhận biến mất rồi mới bấm Esc.
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(block).toContainText("Đã nhận sân");
  });
});

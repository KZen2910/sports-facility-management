import { expect, type Page } from "@playwright/test";

/** Ngày YYYY-MM-DD theo giờ Việt Nam, `days` ngày kể từ hôm nay (API chỉ nhận hôm nay → 13 ngày tới). */
export function vnDate(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

/**
 * Mở trang chi tiết cụm sân từ danh sách tìm sân: gõ tên vào ô lọc (nếu bộ lọc đang hiện; trên điện
 * thoại bộ lọc thu gọn nên bỏ qua) rồi bấm vào kết quả.
 */
export async function openVenueFromSearch(page: Page, name: string): Promise<void> {
  await page.goto("/venues");
  const search = page.getByRole("searchbox", { name: "Tên hoặc địa chỉ" });
  if (await search.isVisible()) {
    await search.fill(name);
    await page.getByRole("button", { name: "Lọc" }).click();
  }
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/**
 * Trên trang chi tiết cụm sân: chọn ngày `days` ngày sau hôm nay rồi bấm ô "Trống" đầu tiên của lưới (bảng trên máy tính, danh sách giờ trên điện thoại).
 * Chọn ô động (không ghi cứng giờ) để test chạy lại được lúc nào cũng được, kể cả khi dữ liệu mẫu đổi.
 * Đợi tới khi lưới là của đúng ngày (đường dẫn của ô có `date=…`) rồi mới bấm.
 */
export async function pickFirstFreeSlot(page: Page, days: number): Promise<void> {
  await page
    .getByRole("radiogroup", { name: "Chọn ngày xem lịch sân" })
    .getByRole("radio")
    .nth(days)
    .click();
  const slot = page.getByRole("link", { name: /Trống/ }).first();
  await expect(slot).toHaveAttribute("href", new RegExp(`date=${vnDate(days)}`));
  await slot.click();
  await expect(page).toHaveURL(/\/booking\/new\?/);
}

/** Mã đơn "#004477" từ dòng "Mã đơn #004477" của màn hình đặt xong. */
export async function bookingCodeFromSuccess(page: Page): Promise<string> {
  const line = page.getByText(/^Mã đơn #\d+$/);
  await expect(line).toBeVisible();
  const code = /#\d+/.exec((await line.textContent()) ?? "")?.[0];
  if (!code) throw new Error("Không đọc được mã đơn ở màn hình đặt xong");
  return code;
}

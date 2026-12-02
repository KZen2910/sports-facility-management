import { randomUUID } from "node:crypto";
import { expect, request, type Page } from "@playwright/test";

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

/**
 * Bảo đảm khách (customer@) có một cuộc chat ĐANG MỞ tới cụm "Sân thể thao Ánh Dương" (staff@ được gán),
 * để test Hộp thư không phụ thuộc dữ liệu seed hay thứ tự test. Gọi API qua web bằng cookie phiên của khách.
 * Đã có cuộc mở (kể cả của test trước) thì dùng lại. Trả mã cuộc.
 */
export async function ensureOpenCustomerChat(
  baseURL: string | undefined,
  storageState: string,
): Promise<number> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const start = await api.get("/api/chat/start");
    expect(start.status(), "GET /api/chat/start").toBe(200);
    const { data } = (await start.json()) as {
      data: { current: { id: number } | null; venues: Array<{ id: number; name: string }> };
    };
    if (data.current) return data.current.id;
    const venue = data.venues.find((v) => v.name === "Sân thể thao Ánh Dương");
    if (!venue) throw new Error("Không thấy cụm Ánh Dương trong danh sách cụm của chat");
    const created = await api.post("/api/chat/conversations", {
      data: { venueId: venue.id, text: "Tin mở cuộc cho test Hộp thư", clientMsgId: randomUUID() },
    });
    expect(created.status(), "POST /api/chat/conversations").toBe(201);
    const body = (await created.json()) as { data: { conversation: { id: number } } };
    return body.data.conversation.id;
  } finally {
    await api.dispose();
  }
}

/** Kết thúc cuộc chat đang mở của khách (nếu có) để test bắt đầu từ trạng thái "chưa có cuộc nào". */
export async function closeOpenCustomerChat(
  baseURL: string | undefined,
  storageState: string,
): Promise<void> {
  const api = await request.newContext({ baseURL, storageState });
  try {
    const unread = await api.get("/api/chat/unread");
    expect(unread.status(), "GET /api/chat/unread").toBe(200);
    const { data } = (await unread.json()) as { data: { conversationId: number | null } };
    if (data.conversationId === null) return;
    const closed = await api.post(`/api/chat/conversations/${data.conversationId}/close`, {
      data: {},
    });
    expect([200, 409]).toContain(closed.status());
  } finally {
    await api.dispose();
  }
}

import { expect, request, type APIRequestContext } from "@playwright/test";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import { vnDate } from "./support";

// Dùng chung cho notifications.spec.ts / notifications.mobile.spec.ts (notification-center): tạo đơn, huỷ hộ,
// giao việc qua API thật; đọc thông báo của một tài khoản qua REST. Chỉ chạy được khi backend đã có
// /api/notifications* (design 2) và chạy ở CI (docs/testing.md).

export const VENUE_SLUG = "san-the-thao-anh-duong";
/** Ngày đặt thử (+11) khác các spec khác (+10 realtime-slots) để ít đụng đơn của nhau. */
export const BOOK_DAYS = 11;
/** Huy hiệu phải tăng trong ≤ 5 giây (BR-10); chừa thêm 3 giây cho runner chậm. */
export const REALTIME_MS = 8000;
/** Thông báo của thao tác có hoàn tác tới sau khoảng 45 giây (TQ-1). */
export const DELAYED_MS = 70_000;

export type NotificationRow = {
  id: number;
  type: string;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
};

export const apiAs = (role: keyof typeof ACCOUNTS): Promise<APIRequestContext> =>
  request.newContext({ baseURL: E2E_WEB_URL, storageState: ACCOUNTS[role].file });

async function json<T>(response: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
  return ((await response.json()) as { data: T }).data;
}

export async function listNotifications(api: APIRequestContext): Promise<NotificationRow[]> {
  const res = await api.get("/api/notifications?limit=50");
  expect(res.status(), "GET /api/notifications").toBe(200);
  return (await json<{ items: NotificationRow[] }>(res)).items;
}

export async function unreadCount(api: APIRequestContext): Promise<number> {
  const res = await api.get("/api/notifications/unread-count");
  expect(res.status(), "GET /api/notifications/unread-count").toBe(200);
  return (await json<{ count: number }>(res)).count;
}

/** Đánh dấu tất cả đã đọc để mỗi test bắt đầu từ huy hiệu 0 (không phụ thuộc test trước). */
export async function clearUnread(api: APIRequestContext): Promise<void> {
  const res = await api.post("/api/notifications/read-all", { data: {} });
  expect(res.status(), "POST /api/notifications/read-all").toBe(200);
}

/** Khách đặt một khung 1 giờ trống đầu tiên (ngày +11). Trả mã đơn và hàm huỷ để dọn dẹp. */
export async function bookFreeHour(customer: APIRequestContext): Promise<{ id: number }> {
  const date = vnDate(BOOK_DAYS);
  const res = await customer.get(`/api/venues/${VENUE_SLUG}/availability?date=${date}`);
  expect(res.status()).toBe(200);
  type Grid = { courts: Array<{ id: number; cells: Array<{ start: string; status: string }> }> };
  const grid = await json<Grid>(res);
  for (const court of grid.courts) {
    for (let i = 0; i < court.cells.length - 1; i += 1) {
      if (court.cells[i].status !== "AVAILABLE" || court.cells[i + 1].status !== "AVAILABLE") {
        continue;
      }
      const begin = new Date(`${date}T${court.cells[i].start}:00+07:00`).getTime();
      const range = {
        startAt: new Date(begin).toISOString(),
        endAt: new Date(begin + 3_600_000).toISOString(),
      };
      const quote = await customer.get(
        `/api/bookings/quote?courtId=${court.id}&startAt=${range.startAt}&endAt=${range.endAt}`,
      );
      const { totalPrice } = await json<{ totalPrice: string }>(quote);
      const created = await customer.post("/api/bookings", {
        data: { courtId: court.id, ...range, expectedPrice: totalPrice },
      });
      expect(created.status(), "POST /api/bookings").toBe(201);
      return { id: (await json<{ id: number }>(created)).id };
    }
  }
  throw new Error(`Ngày ${date} không có khung 1 giờ trống để thử`);
}

export async function cancelBookingQuietly(customer: APIRequestContext, id: number): Promise<void> {
  const res = await customer.post(`/api/me/bookings/${id}/cancel`, { data: {} });
  // Dọn dẹp: đơn có thể đã huỷ bởi chính test
  expect.soft([200, 409, 422], `huỷ đơn ${id} khi dọn dẹp`).toContain(res.status());
}

export async function myId(api: APIRequestContext): Promise<number> {
  const res = await api.get("/api/auth/me");
  expect(res.status()).toBe(200);
  return (await json<{ id: number }>(res)).id;
}

/** Quản lý tạo việc giao cho `assigneeId`. */
export async function createTaskFor(
  admin: APIRequestContext,
  assigneeId: number,
  title: string,
): Promise<{ id: number }> {
  const res = await admin.post("/api/admin/tasks", { data: { title, assigneeId } });
  expect(res.status(), "POST /api/admin/tasks").toBe(201);
  return { id: (await json<{ id: number }>(res)).id };
}

export async function deleteTaskQuietly(admin: APIRequestContext, id: number): Promise<void> {
  // Xoá việc cần `version` hiện tại (409 nếu cũ): đọc chi tiết trước
  const detail = await admin.get(`/api/admin/tasks/${id}`);
  if (detail.status() === 404) return;
  const { version } = await json<{ version: number }>(detail);
  const res = await admin.delete(`/api/admin/tasks/${id}?version=${version}`);
  expect.soft([200, 204, 404], `xoá việc ${id} khi dọn dẹp`).toContain(res.status());
}

import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD, NO_SESSION } from "./env";
import {
  DELAYED_MS,
  REALTIME_MS,
  apiAs,
  bookFreeHour,
  cancelBookingQuietly,
  clearUnread,
  createTaskFor,
  deleteTaskQuietly,
  listNotifications,
  myId,
} from "./notification-support";

// Trung tâm thông báo (notification-center, TC-1848..1850, TC-1843). Cần API THẬT có /api/notifications*
// và luồng SSE `notification` (design 2, 2.6); chạy ở CI. Mỗi test tự đưa huy hiệu về 0 trước khi bắt đầu.
// Thao tác có hoàn tác (huỷ hộ) tới sau khoảng 45 giây (TQ-1), nên test đó đặt thời hạn dài.

/** Tiêu đề có đúng mã đơn (không nhầm #149 với #1493). */
const titleHasId = (title: string, id: number | null) =>
  id !== null && new RegExp(`#${id}(?!\\d)`).test(title);
const UNREAD_NAME = /^Thông báo, \d+ chưa đọc$/;
const bell = (page: Page) => page.getByRole("button", { name: /^Thông báo/ });
const panel = (page: Page) => page.getByRole("dialog", { name: "Thông báo" });

test.describe("khách chưa đăng nhập (TC-1848)", () => {
  test.use({ storageState: NO_SESSION });

  test("trang công khai không có chuông, không gọi API thông báo, không mở EventSource; đăng nhập xong mới có chuông", async ({
    page,
  }) => {
    const calls: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith("/api/notifications") || pathname === "/api/chat/stream") {
        calls.push(pathname);
      }
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __streams: number; EventSource: typeof EventSource };
      w.__streams = 0;
      const Original = w.EventSource;
      w.EventSource = class extends Original {
        constructor(url: string | URL, init?: EventSourceInit) {
          super(url, init);
          w.__streams += 1;
        }
      };
    });

    for (const path of ["/", "/venues", "/login"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(bell(page)).toHaveCount(0);
      await expect(page.getByTestId("bell-placeholder")).toHaveCount(0);
    }
    expect(calls, "không request thông báo / luồng khi chưa đăng nhập").toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __streams: number }).__streams)).toBe(
      0,
    );

    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.customer.email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(bell(page)).toBeVisible();
  });
});

test.describe.serial("thông báo real-time (TC-1849, TC-1850, TC-1843)", () => {
  test("khách đặt sân: huy hiệu của Quản lý và Nhân viên tăng ≤ 5 giây, bấm dòng tới đúng trang, khách không nhận (TC-1849)", async ({
    browser,
    baseURL,
  }) => {
    const [adminCtx, staffCtx] = await Promise.all([
      browser.newContext({ baseURL, storageState: ACCOUNTS.admin.file }),
      browser.newContext({ baseURL, storageState: ACCOUNTS.staff.file }),
    ]);
    const admin = await apiAs("admin");
    const staff = await apiAs("staff");
    const customer = await apiAs("customer");
    await Promise.all([clearUnread(admin), clearUnread(staff), clearUnread(customer)]);
    const adminPage = await adminCtx.newPage();
    const staffPage = await staffCtx.newPage();
    let bookingId: number | null = null;
    try {
      await adminPage.goto("/admin");
      await staffPage.goto("/staff");
      // Các spec khác chạy song song và cũng tạo thông báo cho cùng tài khoản, nên không đòi huy hiệu
      // "đúng 1": mở sẵn danh sách rồi kiểm dòng của ĐƠN NÀY tới qua SSE (không tải lại) trong ≤ 5 giây
      await expect(bell(adminPage)).toBeVisible();
      await expect(bell(staffPage)).toBeVisible();
      // Luồng SSE đã mở sau khi trang rảnh
      await adminPage.waitForLoadState("networkidle");
      await staffPage.waitForLoadState("networkidle");
      await bell(adminPage).click();
      await bell(staffPage).click();
      await expect(panel(adminPage)).toBeVisible();
      await expect(panel(staffPage)).toBeVisible();

      bookingId = (await bookFreeHour(customer)).id;
      const rowOf = (page: Page) =>
        panel(page)
          .getByRole("listitem")
          .filter({ hasText: `Đơn mới #${bookingId}` });

      await expect(rowOf(adminPage)).toHaveCount(1, { timeout: REALTIME_MS });
      await expect(rowOf(staffPage)).toHaveCount(1, { timeout: REALTIME_MS });

      await rowOf(adminPage).getByRole("button").first().click();
      await expect(adminPage).toHaveURL(new RegExp(`/admin/bookings\\?bookingId=${bookingId}`));
      // Trang đích mở hộp chi tiết đơn (modal) nên các phần tử còn lại bị aria-hidden: tìm chuông theo thuộc tính
      await expect(adminPage.locator('button[aria-label^="Thông báo"]')).toBeVisible();

      await rowOf(staffPage).getByRole("button").first().click();
      await expect(staffPage).toHaveURL(/\/staff$/);

      // Khách tự đặt không nhận thông báo của chính mình (BR-02)
      expect(
        (await listNotifications(customer)).filter((n) => titleHasId(n.title, bookingId)),
      ).toEqual([]);
    } finally {
      if (bookingId !== null) await cancelBookingQuietly(customer, bookingId);
      await Promise.all([adminCtx.close(), staffCtx.close()]);
      await Promise.all([admin.dispose(), staff.dispose(), customer.dispose()]);
    }
  });

  test("Quản lý huỷ hộ rồi giao việc: khách nhận sau ~45 giây, Nhân viên nhận ngay; Quản lý không nhận (TC-1850)", async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(DELAYED_MS + 60_000);
    const admin = await apiAs("admin");
    const staff = await apiAs("staff");
    const customer = await apiAs("customer");
    const customerCtx = await browser.newContext({ baseURL, storageState: ACCOUNTS.customer.file });
    const staffCtx = await browser.newContext({ baseURL, storageState: ACCOUNTS.staff.file });
    let bookingId: number | null = null;
    let taskId: number | null = null;
    try {
      const booking = await bookFreeHour(customer);
      bookingId = booking.id;
      await Promise.all([clearUnread(admin), clearUnread(staff), clearUnread(customer)]);
      const customerPage = await customerCtx.newPage();
      const staffPage = await staffCtx.newPage();
      await customerPage.goto("/account/bookings");
      await staffPage.goto("/staff/tasks");
      await customerPage.waitForLoadState("networkidle");

      // Giao việc: Nhân viên nhận ngay
      taskId = (await createTaskFor(admin, await myId(staff), "Thay lưới Sân 2 (E2E)")).id;
      await expect(bell(staffPage)).toHaveAccessibleName(UNREAD_NAME, { timeout: REALTIME_MS });
      await bell(staffPage).click();
      const taskRow = panel(staffPage)
        .getByRole("listitem")
        .filter({ hasText: "Thay lưới Sân 2 (E2E)" })
        .first();
      await expect(taskRow).toContainText("Việc mới được giao");
      await taskRow.getByRole("button").first().click();
      await expect(staffPage).toHaveURL(/\/staff\/tasks/);

      // Quản lý huỷ hộ: thông báo tới sau khi hết cửa sổ hoàn tác (~45 giây)
      const cancelled = await admin.post(`/api/admin/bookings/${booking.id}/cancel`, {
        data: { reason: "Sân bảo trì" },
      });
      expect(cancelled.status(), "Quản lý huỷ đơn").toBe(200);
      // Mở sẵn danh sách rồi chờ dòng của ĐƠN NÀY tới qua SSE sau cửa sổ hoàn tác (~45 giây)
      await bell(customerPage).click();
      const row = panel(customerPage)
        .getByRole("listitem")
        .filter({ hasText: `Đơn #${booking.id} đã bị huỷ` });
      await expect(row).toHaveCount(1, { timeout: DELAYED_MS });
      await expect(row).toContainText("Sân bảo trì");
      await row.getByRole("button").first().click();
      await expect(customerPage).toHaveURL(/\/account\/bookings/);

      // Người thao tác không nhận thông báo của chính mình (không có dòng nào về đơn này cho Quản lý)
      const adminRows = await listNotifications(admin);
      expect(
        adminRows.filter((n) => n.type !== "BOOKING_CREATED" && titleHasId(n.title, booking.id)),
      ).toEqual([]);
    } finally {
      if (taskId !== null) await deleteTaskQuietly(admin, taskId);
      if (bookingId !== null) await cancelBookingQuietly(customer, bookingId);
      await Promise.all([customerCtx.close(), staffCtx.close()]);
      await Promise.all([admin.dispose(), staff.dispose(), customer.dispose()]);
    }
  });

  test("việc đã gỡ người làm: thông báo cũ bị ẩn khỏi danh sách và không tính vào huy hiệu (TC-1843b)", async ({
    browser,
    baseURL,
  }) => {
    const admin = await apiAs("admin");
    const staff = await apiAs("staff");
    const staffCtx = await browser.newContext({ baseURL, storageState: ACCOUNTS.staff.file });
    let taskId: number | null = null;
    try {
      await clearUnread(staff);
      const title = "Việc sẽ gỡ người làm (E2E)";
      const task = await createTaskFor(admin, await myId(staff), title);
      taskId = task.id;
      const hasRow = async () =>
        (await listNotifications(staff)).some((n) => n.body.includes(title));
      await expect.poll(hasRow, { timeout: 5000 }).toBe(true);

      const page = await staffCtx.newPage();
      await page.goto("/staff/tasks");
      await expect(bell(page)).toHaveAccessibleName(UNREAD_NAME, { timeout: REALTIME_MS });

      // Quản lý bỏ người làm (không giao cho ai): thông báo của việc này ẩn theo phạm vi đọc (Q6).
      // Các spec khác chạy song song và cũng giao việc cho Nhân viên nên chỉ kiểm dòng của việc NÀY.
      const patch = await admin.patch(`/api/admin/tasks/${task.id}`, {
        data: { assigneeId: null, version: 0 },
      });
      expect(patch.status(), "PATCH /api/admin/tasks").toBe(200);
      await expect.poll(hasRow, { timeout: 5000 }).toBe(false);

      await page.reload();
      await bell(page).click();
      await expect(panel(page)).toBeVisible();
      await expect(panel(page).getByText(title)).toHaveCount(0);
    } finally {
      if (taskId !== null) await deleteTaskQuietly(admin, taskId);
      await staffCtx.close();
      await Promise.all([admin.dispose(), staff.dispose()]);
    }
  });
});

import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import { ACCOUNTS, DEMO_PASSWORD, NO_SESSION } from "./env";
import { vnDate } from "./support";

// Lưới giờ trống real-time (realtime-slots, roadmap bước 18), 2 trình duyệt: A là khách vãng lai xem
// lưới; B (customer@, cookie phiên đã lưu bởi auth.setup) đặt / huỷ qua API. Chạy trên bản build thật
// như các spec khác. Ngày chọn động (+10) và ô Trống đầu tiên, nên chạy lại lúc nào cũng được.

const SLUG = "san-the-thao-anh-duong";
const DAYS = 10;
const THREE_SECONDS = 3000;
const SETTLED_MS = 13_000; // 3 giây + cửa sổ gộp 10 giây (BR-05)

type Cell = { start: string; status: string };
type Grid = { courts: Array<{ id: number; name: string; cells: Cell[] }> };

async function firstFreeHour(api: APIRequestContext) {
  const res = await api.get(`/api/venues/${SLUG}/availability?date=${vnDate(DAYS)}`);
  expect(res.status()).toBe(200);
  const grid = ((await res.json()) as { data: Grid }).data;
  for (const court of grid.courts) {
    for (let i = 0; i < court.cells.length - 1; i += 1) {
      if (court.cells[i].status === "AVAILABLE" && court.cells[i + 1].status === "AVAILABLE") {
        return { courtId: court.id, courtName: court.name, start: court.cells[i].start };
      }
    }
  }
  throw new Error("Không có khung 1 giờ trống để thử");
}

const toRange = (date: string, start: string) => {
  const begin = new Date(`${date}T${start}:00+07:00`).getTime();
  return {
    startAt: new Date(begin).toISOString(),
    endAt: new Date(begin + 3_600_000).toISOString(),
  };
};

async function book(api: APIRequestContext, courtId: number, start: string) {
  const range = toRange(vnDate(DAYS), start);
  const quote = await api.get(
    `/api/bookings/quote?courtId=${courtId}&startAt=${range.startAt}&endAt=${range.endAt}`,
  );
  const { totalPrice } = ((await quote.json()) as { data: { totalPrice: string } }).data;
  const res = await api.post("/api/bookings", {
    data: { courtId, ...range, expectedPrice: totalPrice },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { data: { id: number } }).data.id;
}

async function openGrid(page: Page) {
  await page.goto(`/venues/${SLUG}?date=${vnDate(DAYS)}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("grid-freshness")).toBeVisible();
  // Luồng mở sau khi trang rảnh: chờ dòng "Lịch tự cập nhật"
  await expect(page.getByTestId("grid-freshness")).toContainText("Lịch tự cập nhật", {
    timeout: 15_000,
  });
}

// Máy tính: ô là `cell` của bảng "Lịch sân theo giờ" (tên "Đã đặt , Sân bóng 1, 06:00"); mobile: `li` trong
// danh sách "Giờ của <sân>". Cùng lúc chỉ một bố cục hiển thị.
const cell = (page: Page, courtName: string, start: string) =>
  page.getByRole("cell", { name: new RegExp(`${courtName}, ${start}$`) }).or(
    page
      .getByRole("list", { name: /^Giờ của / })
      .first()
      .getByText(start, { exact: true })
      .locator("xpath=ancestor::li"),
  );

test.describe.serial("lưới real-time", () => {
  test("TC-M01/M02/M15/M16: B đặt rồi huỷ, ô của A đổi không reload, không tải mã chat, không lỗi console", async ({
    browser,
    baseURL,
  }) => {
    const bApi = await request.newContext({ baseURL, storageState: "e2e/.auth/customer.json" });
    const free = await firstFreeHour(bApi);
    const context = await browser.newContext();
    const a = await context.newPage();
    const errors: string[] = [];
    const scripts: string[] = [];
    let loads = 0;
    a.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    a.on("request", (r) => r.resourceType() === "script" && scripts.push(r.url()));
    a.on("load", () => (loads += 1));

    await openGrid(a);
    // Chọn sân con chứa khung trống (mobile có chọn sân con)
    const picker = a.getByRole("radiogroup", { name: "Chọn sân con" });
    if (await picker.isVisible())
      await picker.getByRole("radio", { name: new RegExp(free.courtName) }).click();
    const scrollY = await a.evaluate(() => window.scrollY);

    const bookingId = await book(bApi, free.courtId, free.start);
    const t0 = Date.now();
    await expect(cell(a, free.courtName, free.start)).toContainText("Đã đặt", {
      timeout: THREE_SECONDS,
    });
    expect(Date.now() - t0).toBeLessThanOrEqual(THREE_SECONDS + 500);
    expect(loads).toBe(1);
    expect(await a.evaluate(() => window.scrollY)).toBe(scrollY);

    const cancel = await bApi.post(`/api/me/bookings/${bookingId}/cancel`, { data: {} });
    expect(cancel.status()).toBe(200);
    await expect(cell(a, free.courtName, free.start)).toContainText("Trống", {
      timeout: SETTLED_MS,
    });

    expect(scripts.some((url) => /chat/i.test(url) && !/chat-widget/.test(url))).toBe(false);
    expect(errors).toEqual([]);
    await context.close();
    await bApi.dispose();
  });

  test("TC-M10/M11: luồng bị chặn → 'Lịch tự làm mới mỗi phút', không hộp lỗi; sau 60 giây tự làm mới", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const a = await context.newPage();
    await a.clock.install();
    let streamTries = 0;
    // URL luồng có ?tab=… (fix luồng ma) nên glob "**/availability/stream" không còn khớp
    await a.route(/\/availability\/stream(\?|$)/, (route) => {
      streamTries += 1;
      return route.abort();
    });
    await a.goto(`/venues/${SLUG}?date=${vnDate(DAYS)}`);
    await expect(a.getByRole("heading", { level: 1 })).toBeVisible();
    // Đồng hồ giả: phải đợi luồng ĐÃ được mở (và bị chặn) rồi mới tua, nếu không các timer chưa được đặt
    for (let i = 0; i < 20 && streamTries === 0; i += 1) await a.clock.runFor(500);
    expect(streamTries).toBeGreaterThan(0);
    await a.clock.fastForward(15_000);
    await expect(a.getByTestId("grid-freshness")).toContainText("Lịch tự làm mới mỗi phút");
    await expect(a.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
    let grids = 0;
    a.on("request", (r) => /\/availability\?date=/.test(r.url()) && (grids += 1));
    await a.clock.fastForward(61_000);
    await expect.poll(() => grids).toBeGreaterThanOrEqual(1);
    await context.close();
  });

  test("TC-M06: đổi ngày không mở thêm luồng (1 EventSource) và ngày khác tải đúng", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const a = await context.newPage();
    let streams = 0;
    a.on("request", (r) => /\/availability\/stream/.test(r.url()) && (streams += 1));
    await openGrid(a);
    const days = a.getByRole("radiogroup", { name: "Chọn ngày xem lịch sân" }).getByRole("radio");
    await days.nth(DAYS + 1).click();
    await expect(days.nth(DAYS + 1)).toBeChecked();
    await a.waitForTimeout(1500);
    await days.nth(DAYS - 1).click();
    await expect(days.nth(DAYS - 1)).toBeChecked();
    await a.waitForTimeout(1500);
    expect(streams).toBe(1);
    await context.close();
  });

  test("TC-M07/L09: A ở /booking/new (375px) bị mất giờ → alert + gợi ý, chọn gợi ý rồi đặt được", async ({
    browser,
    baseURL,
  }) => {
    const bApi = await request.newContext({ baseURL, storageState: "e2e/.auth/customer.json" });
    const free = await firstFreeHour(bApi);
    // A là khách thứ hai (khach2@): đăng nhập qua API trong chính context (cookie phiên nằm ở context)
    const context = await browser.newContext({
      storageState: NO_SESSION,
      viewport: { width: 375, height: 667 },
    });
    const login = await context.request.post(`${baseURL}/api/auth/login`, {
      data: { email: "khach2@demo.local", password: DEMO_PASSWORD },
    });
    expect(login.status()).toBe(200);
    const a = await context.newPage();
    await a.goto(
      `/booking/new?courtId=${free.courtId}&date=${vnDate(DAYS)}&start=${free.start}&duration=60`,
    );
    await expect(a.getByRole("button", { name: "Xác nhận đặt sân" }).first()).toBeVisible();
    const bookingId = await book(bApi, free.courtId, free.start);
    await expect(a.getByTestId("lost-notice")).toContainText("vừa được đặt", {
      timeout: SETTLED_MS,
    });
    expect(await a.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true,
    );
    const suggestions = a.getByRole("region", { name: "Giờ trống gần nhất" });
    await expect(suggestions).toBeVisible();
    // L09: vùng bấm gợi ý >= 44px; thông báo không đẩy trang rộng ra
    const pick = suggestions.getByRole("button").first();
    const box = await pick.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    // M07: chọn gợi ý (KHÔNG tự gửi đơn) rồi xác nhận thì đặt thành công
    await pick.click();
    await expect(a.getByTestId("lost-notice")).not.toContainText("vừa được đặt");
    await a.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(a.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    await bApi.post(`/api/me/bookings/${bookingId}/cancel`, { data: {} });
    await context.close();
    await bApi.dispose();
  });

  // ux-power TC-092 (BR-15): Quản lý huỷ hộ rồi hoàn tác một đơn → ô của A (khách vãng lai) đổi
  // "Đã đặt" → "Trống" → "Đã đặt" không cần tải lại trang. Hoàn tác phải nằm trong 30 giây của máy chủ.
  test("TC-092: Quản lý huỷ hộ rồi hoàn tác, ô của A đổi không reload", async ({
    browser,
    baseURL,
  }) => {
    const bApi = await request.newContext({ baseURL, storageState: ACCOUNTS.customer.file });
    const adminApi = await request.newContext({ baseURL, storageState: ACCOUNTS.admin.file });
    const context = await browser.newContext();
    let bookingId: number | null = null;
    try {
      const free = await firstFreeHour(bApi);
      const a = await context.newPage();
      let loads = 0;
      a.on("load", () => (loads += 1));
      await openGrid(a);
      const picker = a.getByRole("radiogroup", { name: "Chọn sân con" });
      if (await picker.isVisible())
        await picker.getByRole("radio", { name: new RegExp(free.courtName) }).click();

      bookingId = await book(bApi, free.courtId, free.start);
      await expect(cell(a, free.courtName, free.start)).toContainText("Đã đặt", {
        timeout: SETTLED_MS,
      });

      const cancel = await adminApi.post(`/api/admin/bookings/${bookingId}/cancel`, {
        data: { reason: "E2E: huỷ hộ rồi hoàn tác" },
      });
      expect(cancel.status(), "POST cancel").toBe(200);
      const { data } = (await cancel.json()) as { data: { undo: { eventId: number } } };
      await expect(cell(a, free.courtName, free.start)).toContainText("Trống", {
        timeout: SETTLED_MS,
      });

      const undo = await adminApi.post(`/api/admin/bookings/${bookingId}/cancel/undo`, {
        data: { eventId: data.undo.eventId },
      });
      expect(undo.status(), "POST cancel/undo").toBe(200);
      await expect(cell(a, free.courtName, free.start)).toContainText("Đã đặt", {
        timeout: SETTLED_MS,
      });
      expect(loads).toBe(1);
    } finally {
      if (bookingId !== null) {
        const res = await bApi.post(`/api/me/bookings/${bookingId}/cancel`, { data: {} });
        expect.soft([200, 409, 422], "huỷ đơn khi dọn dẹp").toContain(res.status());
      }
      await context.close();
      await bApi.dispose();
      await adminApi.dispose();
    }
  });
});

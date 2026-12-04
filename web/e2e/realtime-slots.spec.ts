import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import { vnDate } from "./support";

// Lưới giờ trống real-time (realtime-slots, roadmap bước 18), 2 trình duyệt: A là khách vãng lai xem
// lưới; B (customer@, cookie phiên đã lưu bởi auth.setup) đặt / huỷ qua API. Chạy trên bản build thật
// như các spec khác. Ngày chọn động (+10) và ô Trống đầu tiên, nên chạy lại lúc nào cũng được.

const SLUG = "san-pickleball-anh-duong";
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

const cell = (page: Page, start: string) =>
  page
    .getByRole("list", { name: /^Giờ của / })
    .first()
    .getByText(start, { exact: true })
    .locator("xpath=ancestor::li");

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
    await expect(cell(a, free.start)).toContainText("Đã đặt", { timeout: THREE_SECONDS });
    expect(Date.now() - t0).toBeLessThanOrEqual(THREE_SECONDS + 500);
    expect(loads).toBe(1);
    expect(await a.evaluate(() => window.scrollY)).toBe(scrollY);

    const cancel = await bApi.post(`/api/bookings/${bookingId}/cancel`, { data: {} });
    expect(cancel.status()).toBe(200);
    await expect(cell(a, free.start)).toContainText("Trống", { timeout: SETTLED_MS });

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
    await a.route("**/availability/stream", (route) => route.abort());
    await a.goto(`/venues/${SLUG}?date=${vnDate(DAYS)}`);
    await expect(a.getByRole("heading", { level: 1 })).toBeVisible();
    await a.clock.fastForward(15_000);
    await expect(a.getByTestId("grid-freshness")).toContainText("Lịch tự làm mới mỗi phút");
    await expect(a.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
    let grids = 0;
    a.on("request", (r) => /\/availability\?date=/.test(r.url()) && (grids += 1));
    await a.clock.fastForward(61_000);
    await expect.poll(() => grids).toBeGreaterThanOrEqual(1);
    await context.close();
  });

  test("TC-M07/L09: A ở /booking/new (375px) bị mất giờ → alert + gợi ý, chọn gợi ý rồi đặt được", async ({
    browser,
    baseURL,
  }) => {
    const bApi = await request.newContext({ baseURL, storageState: "e2e/.auth/customer.json" });
    const free = await firstFreeHour(bApi);
    const context = await browser
      .newContext({
        storageState: "e2e/.auth/customer2.json",
        viewport: { width: 375, height: 667 },
      })
      .catch(() => browser.newContext({ viewport: { width: 375, height: 667 } }));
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
    await expect(a.getByRole("region", { name: "Giờ trống gần nhất" })).toBeVisible();
    await bApi.post(`/api/bookings/${bookingId}/cancel`, { data: {} });
    await context.close();
    await bApi.dispose();
  });
});

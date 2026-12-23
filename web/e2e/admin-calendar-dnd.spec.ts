import {
  expect,
  request,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { formatBookingCode } from "../src/lib/format";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import { vnDate } from "./support";

// Lịch tổng: dời đơn bằng kéo thả / hộp "Dời đơn" và hoàn tác (admin-calendar-dnd, roadmap bước 22,
// TC-104, TC-164..TC-173). Chạy trên bản build thật như các spec khác. Mọi dữ liệu do test tạo qua API
// (khách customer@ đặt, Quản lý admin@ dời) và được HUỶ ở `finally`: customer@ chỉ có tối đa 10 đơn
// sắp tới. Ngày / giờ chọn động (ô trống đầu tiên, 1 giờ trong giờ thường), nên chạy lại lúc nào cũng
// được.
//
// Không phủ ở E2E (có test tích hợp / đơn vị): TC-171 phần "đơn khách ngoài seed của Quản lý demo bị
// chặn" vì E2E đặt DEMO_READONLY_EMAILS rỗng (admin@demo.local là Quản lý thường) – xem API TC-075..077,
// TC-121 và web TC-145.

const SLUG = "san-the-thao-anh-duong";
const DAY = 86_400_000;

type Cell = { start: string; status: string };
type Availability = {
  courts: Array<{ id: number; name: string; sportId: number; cells: Cell[] }>;
};

const addDate = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = CN
const weekStartOf = (date: string): string => addDate(date, -((weekdayOf(date) + 6) % 7));
const atVn = (date: string, hhmm: string): string =>
  new Date(`${date}T${hhmm}:00+07:00`).toISOString();

type Court = { id: number; name: string };
type Fixture = {
  venueId: number;
  date: string; // ngày đặt: Thứ Hai – Thứ Sáu để Thứ Bảy cùng tuần
  saturday: string;
  weekStart: string;
  start: string; // "HH:mm"
  startAt: string;
  endAt: string;
  courtA: Court;
  courtB: Court;
  bookingId: number;
  price: string;
  calendarUrl: string;
  cleanup: () => Promise<void>;
};

async function json<T>(response: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<T> {
  return ((await response.json()) as { data: T }).data;
}

async function adminVenueId(admin: APIRequestContext, slug: string): Promise<number> {
  const res = await admin.get("/api/admin/venues?pageSize=50");
  expect(res.status(), "GET /api/admin/venues").toBe(200);
  const venue = (await json<Array<{ id: number; slug: string }>>(res)).find((v) => v.slug === slug);
  if (!venue) throw new Error(`Không thấy cụm ${slug}`);
  return venue.id;
}

/** Khách đặt 1 giờ ở sân A (giờ thường, ≥ 3 ngày tới, Thứ Hai – Thứ Sáu); sân B cùng môn còn trống đúng giờ đó. */
async function createFixture(
  baseURL: string | undefined,
  admin: APIRequestContext,
  options: { occupyB?: boolean } = {},
): Promise<Fixture & { blockerId: number | null }> {
  const customer = await request.newContext({ baseURL, storageState: ACCOUNTS.customer.file });
  const created: number[] = [];
  const cleanup = async () => {
    try {
      for (const id of created) {
        const res = await customer.post(`/api/me/bookings/${id}/cancel`, { data: {} });
        // expect.soft: ghi nhận lỗi dọn dẹp nhưng không ném, để không che lỗi gốc của test
        expect.soft([200, 409, 422], `huỷ đơn ${id} khi dọn dẹp`).toContain(res.status());
      }
    } finally {
      await customer.dispose();
    }
  };
  try {
    let date = "";
    for (let k = 3; k <= 12 && date === ""; k += 1) {
      const candidate = vnDate(k);
      if (weekdayOf(candidate) >= 1 && weekdayOf(candidate) <= 5) date = candidate;
    }
    const grid = await json<Availability>(
      await customer.get(`/api/venues/${SLUG}/availability?date=${date}`),
    );
    for (const a of grid.courts) {
      for (const b of grid.courts) {
        if (a.id >= b.id || a.sportId !== b.sportId) continue;
        for (let i = 0; i < a.cells.length - 1; i += 1) {
          const start = a.cells[i].start;
          if (start < "08:00" || start > "15:30") continue;
          const free = (c: typeof a) =>
            c.cells[i].status === "AVAILABLE" &&
            c.cells[i + 1]?.status === "AVAILABLE" &&
            c.cells[i].start === start;
          if (!free(a) || !free(b)) continue;

          const startAt = atVn(date, start);
          const endAt = new Date(Date.parse(startAt) + 3_600_000).toISOString();
          // Hai sân phải cùng giá ở khung này: TC-164 kỳ vọng kéo sang sân khác KHÔNG hỏi xác nhận giá
          const priceOf = async (courtId: number) =>
            (
              await json<{ totalPrice: string }>(
                await customer.get(
                  `/api/bookings/quote?courtId=${courtId}&startAt=${startAt}&endAt=${endAt}`,
                ),
              )
            ).totalPrice;
          if ((await priceOf(a.id)) !== (await priceOf(b.id))) continue;
          const book = async (courtId: number) => {
            const quote = await customer.get(
              `/api/bookings/quote?courtId=${courtId}&startAt=${startAt}&endAt=${endAt}`,
            );
            const { totalPrice } = await json<{ totalPrice: string }>(quote);
            const res = await customer.post("/api/bookings", {
              data: { courtId, startAt, endAt, expectedPrice: totalPrice },
            });
            expect(res.status(), "POST /api/bookings").toBe(201);
            const id = (await json<{ id: number }>(res)).id;
            created.push(id);
            return { id, totalPrice };
          };
          const main = await book(a.id);
          const blocker = options.occupyB ? await book(b.id) : null;
          const venueId = await adminVenueId(admin, SLUG);
          const weekStart = weekStartOf(date);
          return {
            venueId,
            date,
            saturday: addDate(weekStart, 5),
            weekStart,
            start,
            startAt,
            endAt,
            courtA: { id: a.id, name: a.name },
            courtB: { id: b.id, name: b.name },
            bookingId: main.id,
            price: main.totalPrice,
            blockerId: blocker?.id ?? null,
            calendarUrl: `/admin/calendar?venueId=${venueId}&week=${weekStart}`,
            cleanup,
          };
        }
      }
    }
    throw new Error("Không có hai sân cùng môn, cùng giá, còn trống 1 giờ để thử");
  } catch (error) {
    await cleanup();
    throw error;
  }
}

type MoveOptions = {
  courts: Array<{
    id: number;
    slots: Array<{ startAt: string; status: string; totalPrice: string | null }>;
  }>;
};

/** Quản lý dời đơn qua API (như "Quản lý khác"): lấy giá ở đúng giờ rồi POST. */
async function apiMove(
  admin: APIRequestContext,
  f: Pick<Fixture, "bookingId" | "courtA" | "startAt">,
  to: { courtId: number; date: string; startAt: string },
): Promise<{ moveId: number }> {
  const options = await json<MoveOptions>(
    await admin.get(
      `/api/admin/bookings/${f.bookingId}/move-options?date=${to.date}&courtId=${to.courtId}`,
    ),
  );
  const slot = options.courts[0]?.slots.find((s) => s.startAt === to.startAt);
  expect(slot?.totalPrice, "giá ở khung đích").toBeTruthy();
  const res = await admin.post(`/api/admin/bookings/${f.bookingId}/move`, {
    data: {
      courtId: to.courtId,
      startAt: to.startAt,
      expectedPrice: slot?.totalPrice,
      expected: { courtId: f.courtA.id, startAt: f.startAt, status: "CONFIRMED" },
    },
  });
  expect(res.status(), "POST /move").toBe(200);
  return { moveId: (await json<{ move: { id: number } }>(res)).move.id };
}

async function bookingNow(admin: APIRequestContext, id: number) {
  const res = await admin.get(`/api/admin/bookings/${id}`);
  expect(res.status()).toBe(200);
  return json<{ court: { id: number }; startAt: string; totalPrice: string }>(res);
}

// --- Giao diện -------------------------------------------------------------------------------

const blockOf = (page: Page, id: number) => page.locator(`button[data-booking-id="${id}"]`);
const cellOf = (page: Page, courtId: number, date: string) =>
  page.locator(`[data-cell="cell:${courtId}:${date}"]`);
const frontToast = (page: Page) => page.locator('[data-sonner-toast][data-front="true"]');

async function openCalendar(page: Page, url: string, bookingId: number) {
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: "Lịch tổng" })).toBeVisible();
  await expect(blockOf(page, bookingId)).toBeVisible();
}

/** Kéo khối đơn bằng chuột thật: rê > 5px để dnd-kit nhận, rê tới ô đích, đợi ô sáng viền rồi thả. */
async function dragTo(page: Page, source: Locator, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("Không đo được khối đơn hoặc ô đích");
  const sx = from.x + from.width / 2;
  const sy = from.y + from.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 12, sy + 12, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + Math.min(24, to.height / 2), { steps: 12 });
  await expect(target).toHaveClass(/ring-2/);
  await page.mouse.up();
}

test.describe("kéo thả trên bảng tuần (1280px)", () => {
  test.use({ storageState: ACCOUNTS.admin.file, viewport: { width: 1280, height: 800 } });

  test("TC-164/TC-104: kéo sang sân khác (giá bằng) rồi Hoàn tác; lịch không mở luồng real-time", async ({
    page,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin);
    try {
      const streams: string[] = [];
      page.on("request", (r) => {
        if (r.resourceType() === "eventsource" || /\/stream(\?|$)/.test(r.url())) {
          streams.push(r.url());
        }
      });
      await openCalendar(page, f.calendarUrl, f.bookingId);
      await expect(
        cellOf(page, f.courtA.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();

      await dragTo(page, blockOf(page, f.bookingId), cellOf(page, f.courtB.id, f.date));
      const toast = frontToast(page);
      await expect(toast).toContainText(/Đã dời đơn #\d+ sang /);
      await expect(toast).toContainText(f.courtB.name);
      await expect(toast.getByRole("button", { name: "Hoàn tác" })).toBeVisible();
      await expect(
        cellOf(page, f.courtB.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();
      expect((await bookingNow(admin, f.bookingId)).court.id).toBe(f.courtB.id);

      await toast.getByRole("button", { name: "Hoàn tác" }).click();
      await expect(frontToast(page)).toContainText(/Đã hoàn tác dời đơn #\d+/);
      await expect(
        cellOf(page, f.courtA.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();
      const after = await bookingNow(admin, f.bookingId);
      expect(after.court.id).toBe(f.courtA.id);
      expect(after.totalPrice).toBe(f.price); // giá cũ, không tính lại

      // TC-104: lịch tổng không có luồng real-time riêng (Q9). Luồng chung duy nhất là của chuông thông
      // báo ở header (notification-center, ADR-0042): cùng một URL chat, mở một lần cho cả tab.
      expect(streams.filter((url) => !url.endsWith("/api/chat/stream"))).toEqual([]);
      expect(new Set(streams).size).toBeLessThanOrEqual(1);
    } finally {
      await f.cleanup();
    }
  });

  test("TC-165: kéo sang Thứ Bảy (giá khác) → hộp xác nhận; Thôi không gửi gì; xác nhận thì dời", async ({
    page,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin);
    try {
      // Tìm khung Thứ Bảy / Chủ Nhật cùng giờ, còn trống và có giá khác giá hiện tại
      let found: { date: string; court: Court; price: string } | null = null;
      for (const date of [f.saturday, addDate(f.saturday, 1)]) {
        for (const court of [f.courtB, f.courtA]) {
          const options = await json<MoveOptions>(
            await admin.get(
              `/api/admin/bookings/${f.bookingId}/move-options?date=${date}&courtId=${court.id}`,
            ),
          );
          const slot = options.courts[0]?.slots.find((x) => x.startAt === atVn(date, f.start));
          if (slot?.status === "FREE" && slot.totalPrice && slot.totalPrice !== f.price) {
            found = { date, court, price: slot.totalPrice };
            break;
          }
        }
        if (found) break;
      }
      expect(found, "phải có khung cuối tuần còn trống và giá khác ngày thường").not.toBeNull();
      const weekend = found!;

      const moves: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "POST" && r.url().endsWith(`/api/admin/bookings/${f.bookingId}/move`)) {
          moves.push(r.url());
        }
      });
      await openCalendar(page, f.calendarUrl, f.bookingId);

      await dragTo(page, blockOf(page, f.bookingId), cellOf(page, weekend.court.id, weekend.date));
      const dialog = page.getByRole("alertdialog", { name: /^Dời đơn #\d+\?$/ });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("Giá:");
      await expect(dialog).toContainText("→");
      await dialog.getByRole("button", { name: "Thôi" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(
        cellOf(page, f.courtA.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();
      expect(moves).toEqual([]);

      await dragTo(page, blockOf(page, f.bookingId), cellOf(page, weekend.court.id, weekend.date));
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Dời đơn", exact: true }).click();
      await expect(frontToast(page)).toContainText(/Đã dời đơn #\d+ sang /);
      await expect(
        cellOf(page, weekend.court.id, weekend.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();
      expect(moves).toHaveLength(1);
      expect((await bookingNow(admin, f.bookingId)).totalPrice).toBe(weekend.price);
    } finally {
      await f.cleanup();
    }
  });

  test("TC-166: kéo vào khung đã có đơn khác → báo trùng giờ, khối về chỗ cũ", async ({
    page,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin, { occupyB: true });
    try {
      await openCalendar(page, f.calendarUrl, f.bookingId);
      await dragTo(page, blockOf(page, f.bookingId), cellOf(page, f.courtB.id, f.date));
      await expect(frontToast(page)).toContainText(
        "Khung giờ mới đã có đơn khác, vui lòng chọn giờ khác",
      );
      await expect(
        cellOf(page, f.courtA.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();
      expect((await bookingNow(admin, f.bookingId)).court.id).toBe(f.courtA.id);
    } finally {
      await f.cleanup();
    }
  });

  test("TC-167: đơn đã bắt đầu không có tay kéo, không có nút Dời đơn; vẫn bấm mở chi tiết", async ({
    page,
    request: admin,
  }) => {
    // Đơn "Khách Kiểm Thử E2E" do api/scripts/e2e-prepare.ts tạo: đang diễn ra (hoặc đã check-in)
    const list = await admin.get(
      `/api/admin/bookings?q=${encodeURIComponent("Kiểm Thử E2E")}&from=${vnDate(-1)}&to=${vnDate(1)}`,
    );
    expect(list.status()).toBe(200);
    const [started] = await json<Array<{ id: number; date: string; venue: { id: number } }>>(list);
    expect(started, "e2e-prepare phải tạo đơn đang diễn ra").toBeDefined();

    const week = weekStartOf(started.date);
    await openCalendar(
      page,
      `/admin/calendar?venueId=${started.venue.id}&week=${week}`,
      started.id,
    );
    const block = blockOf(page, started.id);
    await expect(block).not.toHaveAttribute("aria-roledescription", "đơn kéo được");
    await expect(block.locator("svg.lucide-grip-vertical")).toHaveCount(0);

    await block.click();
    const sheet = page.getByRole("dialog", { name: /^Đơn #\d+/ });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Dời đơn" })).toHaveCount(0);
  });

  test("TC-168: tab 2 chưa tải lại, Quản lý khác đã dời → BOOKING_CHANGED, lịch tự tải lại", async ({
    page,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin);
    try {
      await openCalendar(page, f.calendarUrl, f.bookingId);
      // "Tab 1" (Quản lý khác) dời đơn sang sân B bằng API
      await apiMove(admin, f, { courtId: f.courtB.id, date: f.date, startAt: f.startAt });
      // Lịch tổng không tự cập nhật (Q9): tab 2 vẫn thấy khối ở sân A
      await expect(
        cellOf(page, f.courtA.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();

      await dragTo(page, blockOf(page, f.bookingId), cellOf(page, f.courtB.id, f.date));
      await expect(frontToast(page)).toContainText("Đơn vừa được thay đổi, lịch đã được tải lại");
      // Lịch tải lại: khối ở sân B theo dữ liệu thật
      await expect(
        cellOf(page, f.courtB.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toBeVisible();
      await expect(
        cellOf(page, f.courtA.id, f.date).locator(`[data-booking-id="${f.bookingId}"]`),
      ).toHaveCount(0);
    } finally {
      await f.cleanup();
    }
  });

  test("TC-170: chỉ bàn phím – mở chi tiết, Dời đơn, chọn sân, xác nhận; Esc trả focus về nút Dời đơn", async ({
    page,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin);
    try {
      await openCalendar(page, f.calendarUrl, f.bookingId);
      await blockOf(page, f.bookingId).focus();
      await page.keyboard.press("Enter");
      const sheet = page.getByRole("dialog", { name: /^Đơn #\d+/ });
      await expect(sheet).toBeVisible();

      const openMove = sheet.getByRole("button", { name: "Dời đơn", exact: true });
      for (let i = 0; i < 30; i += 1) {
        if (await openMove.evaluate((el) => el === document.activeElement)) break;
        await page.keyboard.press("Tab");
      }
      await expect(openMove).toBeFocused();
      await page.keyboard.press("Enter");

      const dialog = page.getByRole("dialog", { name: /^Dời đơn #\d+/ });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel("Ngày", { exact: true })).toBeFocused();

      // Esc đóng hộp, focus về nút "Dời đơn"; bảng chi tiết vẫn mở
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(openMove).toBeFocused();
      await expect(sheet).toBeVisible();

      // Mở lại, chọn sân B bằng bàn phím rồi xác nhận
      await page.keyboard.press("Enter");
      await expect(dialog.getByLabel("Ngày", { exact: true })).toBeFocused();
      // Ô ngày của Chromium có 3 phần (ngày / tháng / năm): Tab đi qua từng phần rồi mới sang ô Sân
      const court = dialog.getByRole("combobox", { name: "Sân" });
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press("Tab");
        if (await court.evaluate((el) => el === document.activeElement)) break;
      }
      await expect(court).toBeFocused();
      await page.keyboard.press("Enter");
      const optionB = page.getByRole("option", { name: f.courtB.name, exact: true });
      for (let i = 0; i < 10; i += 1) {
        if (await optionB.evaluate((el) => el === document.activeElement)) break;
        await page.keyboard.press("ArrowDown");
      }
      await expect(optionB).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(court).toContainText(f.courtB.name);

      const confirm = dialog.getByRole("button", { name: "Dời đơn", exact: true });
      await expect(dialog.getByText(/^Mới: /)).toBeVisible();
      for (let i = 0; i < 10; i += 1) {
        if (await confirm.evaluate((el) => el === document.activeElement)) break;
        await page.keyboard.press("Tab");
      }
      await expect(confirm).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(frontToast(page)).toContainText(/Đã dời đơn #\d+ sang /);
      expect((await bookingNow(admin, f.bookingId)).court.id).toBe(f.courtB.id);
    } finally {
      await f.cleanup();
    }
  });

  test("TC-173: sau khi dời (không hoàn tác) khách thấy lịch mới + ghi chú; chi tiết Quản lý có lịch sử", async ({
    page,
    browser,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin);
    try {
      await apiMove(admin, f, { courtId: f.courtB.id, date: f.date, startAt: f.startAt });

      const customerContext = await browser.newContext({
        baseURL,
        storageState: ACCOUNTS.customer.file,
      });
      try {
        const customerPage = await customerContext.newPage();
        await customerPage.goto("/account/bookings");
        const card = customerPage
          .getByRole("article")
          .filter({ hasText: formatBookingCode(f.bookingId) })
          .filter({ hasText: f.courtB.name })
          .filter({
            hasText: /Sân đã đổi lịch đơn này \(trước: /,
          });
        await expect(card.first()).toBeVisible();
        await expect(card.first()).toContainText(f.courtA.name);
      } finally {
        await customerContext.close();
      }

      await page.goto(`${f.calendarUrl}&bookingId=${f.bookingId}`);
      const sheet = page.getByRole("dialog", { name: /^Đơn #\d+/ });
      await expect(sheet).toContainText(/Dời lúc \d{2}:\d{2} \d{2}\/\d{2}\/\d{4} bởi Quản lý/);
      await expect(sheet).toContainText(`${f.courtA.name} · `);
      await expect(sheet).toContainText(`→ ${f.courtB.name} · `);
    } finally {
      await f.cleanup();
    }
  });
});

test.describe("điện thoại 375px", () => {
  test.use({ storageState: ACCOUNTS.admin.file, viewport: { width: 375, height: 667 } });

  test("TC-169: không kéo thả; hộp Dời đơn là Sheet; chọn sân + giờ → dời, có Hoàn tác", async ({
    page,
    baseURL,
    request: admin,
  }) => {
    const f = await createFixture(baseURL, admin);
    try {
      await page.goto(`${f.calendarUrl}&bookingId=${f.bookingId}`);
      const detail = page.getByRole("dialog", { name: /^Đơn #\d+/ });
      await expect(detail).toBeVisible();
      await expect(page.getByTestId("week-table")).toHaveCount(0);
      await expect(page.locator('[aria-roledescription="đơn kéo được"]')).toHaveCount(0);

      await detail.getByRole("button", { name: "Dời đơn", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: /^Dời đơn #\d+/ });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute("data-slot", "sheet-content");
      await expect(dialog).toHaveAttribute("data-side", "bottom");

      await dialog.getByRole("combobox", { name: "Sân" }).click();
      await page.getByRole("option", { name: f.courtB.name, exact: true }).click();
      // Giờ chỗ cũ vẫn được chọn sẵn: tóm tắt hiện giá của sân B
      await expect(dialog.getByText(/^Mới: /)).toContainText(f.courtB.name);
      await expect(dialog.getByText(/^Mới: /)).toContainText("₫");
      const radios = dialog.getByRole("radio");
      await expect(radios.first()).toBeAttached();

      await dialog.getByRole("button", { name: "Dời đơn", exact: true }).click();
      await expect(frontToast(page)).toContainText(/Đã dời đơn #\d+ sang /);
      await expect(frontToast(page).getByRole("button", { name: "Hoàn tác" })).toBeVisible();
      expect((await bookingNow(admin, f.bookingId)).court.id).toBe(f.courtB.id);
    } finally {
      await f.cleanup();
    }
  });
});

test.describe("quyền", () => {
  test("TC-172: khách và nhân viên vào /admin/calendar thấy 'không có quyền'; API /move trả 403", async ({
    browser,
  }) => {
    for (const account of [ACCOUNTS.customer, ACCOUNTS.staff]) {
      const context = await browser.newContext({
        baseURL: E2E_WEB_URL,
        storageState: account.file,
      });
      try {
        const page = await context.newPage();
        await page.goto("/admin/calendar");
        await expect(
          page.getByRole("heading", { level: 1, name: "Bạn không có quyền truy cập trang này" }),
        ).toBeVisible();
        const move = await context.request.post("/api/admin/bookings/1/move", { data: {} });
        expect(move.status()).toBe(403);
        const undo = await context.request.post("/api/admin/bookings/1/move/undo", { data: {} });
        expect(undo.status()).toBe(403);
        const options = await context.request.get(
          `/api/admin/bookings/1/move-options?date=${vnDate(3)}`,
        );
        expect(options.status()).toBe(403);
      } finally {
        await context.close();
      }
    }
  });

  test("TC-172: chưa đăng nhập gọi API dời đơn → 401", async () => {
    const guest = await request.newContext({
      baseURL: E2E_WEB_URL,
      storageState: { cookies: [], origins: [] },
    });
    try {
      expect((await guest.post("/api/admin/bookings/1/move", { data: {} })).status()).toBe(401);
    } finally {
      await guest.dispose();
    }
  });
});

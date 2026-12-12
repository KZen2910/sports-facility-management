import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import {
  VENUE_SLUG,
  axeSerious,
  baselineCls,
  boxOf,
  expectNoHorizontalScroll,
  html,
  measureCls,
  stableCls,
  openSeasonPage,
  overlaps,
  pseudo,
  settle,
  type Box,
  type SeasonSetup,
} from "./season-support";
import { createCustomerBooking, openVenueFromSearch, pickFirstFreeSlot } from "./support";

// Noel nâng cao, ĐỢT 2 (FE-11..17), mã TC theo docs/features/noel-nang-cao/test-cases.md:
// US-05 ô giờ hộp quà TC-521..527, US-06 mở quà TC-544..549, vé TC-558..560, khu NV / QL TC-561..565,
// xem trước TC-567, 568.
// KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR. Hình là hình thật hoặc placeholder: test chỉ kiểm hình học,
// thuộc tính, thời gian và request, không so ảnh.

const VENUE = "Sân thể thao Ánh Dương";
const DAYS_AHEAD = 12;
/**
 * Trang lấy dữ liệu (đơn của tôi, tổng quan): bật và tắt mùa dịch GIỐNG HỆT các phần tử (thanh header,
 * khối số liệu), nhưng tổng dao động 0,002 – 0,006 giữa các lần tải tuỳ lúc dữ liệu về (đo local, cả hai
 * chế độ). Dùng min của 5 lượt và dung sai 0,003: bắt được dịch chuyển do Noel (Hero, thẻ: >= 0,01) mà
 * không đỏ vì nhiễu dữ liệu.
 */
const CLS_DATA_PAGE_TOLERANCE = 0.003;
const MAR_15 = new Date("2027-03-15T12:00:00+07:00");
const GRID = '[data-season-slot="gift-grid"]';
const AVAILABLE = `${GRID} [data-slot-status="available"]`;
const confetti = (page: Page) => page.locator("[data-season-confetti]");
const giftKeys = (page: Page) =>
  page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:")));

/**
 * Khách demo chỉ được 10 đơn sắp tới và 3 chuỗi đang hoạt động (BOOKING_LIMIT_REACHED, 422). Mọi test đặt
 * sân thật của file này đi qua `openBooker`: ghi lại id đơn / chuỗi từ response POST rồi HUỶ ở afterEach,
 * để không làm các spec khác dùng chung tài khoản khách bị 422.
 */
type Tracked = {
  context: BrowserContext;
  ids: number[];
  seriesIds: number[];
  reads: Array<Promise<void>>;
};
const tracked: Tracked[] = [];

async function openBooker(browser: Browser, setup: SeasonSetup) {
  const opened = await openSeasonPage(browser, { role: "customer", ...setup });
  const entry: Tracked = { context: opened.context, ids: [], seriesIds: [], reads: [] };
  tracked.push(entry);
  opened.page.on("response", (response) => {
    if (response.request().method() !== "POST") return;
    const path = new URL(response.url()).pathname;
    const isSeries = path === "/api/recurring-bookings";
    if (path !== "/api/bookings" && !isSeries) return;
    entry.reads.push(
      response
        .json()
        .then(
          (body: {
            data?: { id?: number };
            error?: { details?: Record<string, { id?: number }> };
          }) => {
            const id =
              body.data?.id ?? body.error?.details?.[isSeries ? "recurring" : "booking"]?.id;
            if (typeof id === "number") (isSeries ? entry.seriesIds : entry.ids).push(id);
          },
        )
        .catch(() => undefined),
    );
  });
  return opened;
}

async function cancelTracked() {
  for (const entry of tracked.splice(0)) {
    await Promise.all(entry.reads);
    for (const id of new Set(entry.ids))
      await entry.context.request
        .post(`${E2E_WEB_URL}/api/me/bookings/${id}/cancel`, { data: {} })
        .catch(() => undefined);
    for (const id of new Set(entry.seriesIds))
      await entry.context.request
        .post(`${E2E_WEB_URL}/api/me/recurring-bookings/${id}/cancel`, { data: {} })
        .catch(() => undefined);
    await entry.context.close();
  }
}

/** Lần POST /api/bookings tiếp theo trả 409 ALREADY_BOOKED kèm đơn đã có (nhánh `already` của màn hình thành công). */
async function mockAlreadyBooked(page: Page, booking: unknown) {
  await page.route("**/api/bookings", (route) =>
    route.request().method() !== "POST"
      ? route.fallback()
      : route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "ALREADY_BOOKED", message: "Đã đặt", details: { booking } },
          }),
        }),
  );
}

async function pickAndConfirm(page: Page, days = DAYS_AHEAD) {
  await openVenueFromSearch(page, VENUE);
  await pickFirstFreeSlot(page, days);
}

async function book(page: Page) {
  await pickAndConfirm(page);
  await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
  await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
}

/** Tổng số phần tử trang trí đang hiện (display của cả cây tổ tiên được tính bằng getClientRects). */
const visibleDecoCount = (page: Page) =>
  page.evaluate(
    () =>
      [
        ...document.querySelectorAll(
          '[data-season-deco], [data-season-part="noel"], [data-season-slot^="empty-"]',
        ),
      ].filter((el) => el.getClientRects().length > 0).length,
  );

/** Hộp (viewport) của pseudo-element chỉ có top/left/right/width/height bằng px (dải ruy băng, nơ). */
async function pseudoRect(page: Page, selector: string, which: "::before" | "::after") {
  return page
    .locator(selector)
    .first()
    .evaluate((el, w) => {
      const s = getComputedStyle(el, w);
      if (s.content === "none") return null;
      const host = el.getBoundingClientRect();
      const px = (v: string) => (v === "auto" ? Number.NaN : Number.parseFloat(v));
      const width = px(s.width);
      const height = px(s.height);
      const left = Number.isNaN(px(s.left))
        ? host.right - px(s.right) - width
        : host.left + px(s.left);
      const top = host.top + px(s.top);
      return { left, top, right: left + width, bottom: top + height };
    }, which);
}

/** Các hộp chữ (Range) bên trong một phần tử. */
async function textBoxes(page: Page, selector: string): Promise<Box[]> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      // Chỉ chữ NHÌN THẤY: bỏ phần sr-only (hộp tuyệt đối 1px, chữ bị cắt)
      const out: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest(".sr-only")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects())
          if (r.width > 0 && r.height > 0)
            out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
      return out;
    });
}

// ---------------------------------------------------------------------------------------------
test.describe("US-05 ô giờ hộp quà", () => {
  test("TC-521: SITE_FX: Trống có dải ruy băng + nơ, Đã đặt có dải xám + nơ bạc, Đã chọn nơ nghiêng; ô Nghỉ / Đã qua không hình", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await expect(page.locator(AVAILABLE).first()).toBeVisible();
    expect(await pseudo(page, AVAILABLE, "::before", "content")).not.toBe("none");
    expect(await pseudo(page, AVAILABLE, "::after", "content")).not.toBe("none");
    for (const [status, shaped] of [
      ["booked", true],
      ["unavailable", false],
      ["past", false],
    ] as const) {
      const cell = `${GRID} [data-slot-status="${status}"]`;
      if ((await page.locator(cell).count()) === 0) continue; // phụ thuộc dữ liệu: không có ô loại này thì bỏ qua
      const before = await pseudo(page, cell, "::before", "content");
      const after = await pseudo(page, cell, "::after", "content");
      expect(before !== "none", `${status} ::before`).toBe(shaped);
      expect(after !== "none", `${status} ::after`).toBe(shaped);
    }
    await context.close();

    // Đã chọn (bộ chọn giờ bắt đầu ở /booking/new): nơ nghiêng, chuyển động ≤ 0,3 s
    const booking = await openSeasonPage(browser, { scope: "SITE_FX", role: "customer" });
    await openVenueFromSearch(booking.page, VENUE);
    await pickFirstFreeSlot(booking.page, DAYS_AHEAD);
    const selected = `${GRID} [data-slot-view="selected"]`;
    await expect(booking.page.locator(selected).first()).toBeVisible();
    const transform = await pseudo(booking.page, selected, "::after", "transform");
    expect(transform).not.toBe("none");
    expect(transform).not.toBe("matrix(1, 0, 0, 1, 0, 0)");
    const duration = await pseudo(booking.page, selected, "::after", "transition-duration");
    expect(Number.parseFloat(duration)).toBeLessThanOrEqual(0.3);
    await booking.context.close();
  });

  test("TC-522: SITE: ô như hiện tại, không pseudo hộp quà (ở cả lưới và bộ chọn giờ)", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", role: "customer" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await expect(page.locator(AVAILABLE).first()).toBeVisible();
    expect(await pseudo(page, AVAILABLE, "::before", "content")).toBe("none");
    expect(await pseudo(page, AVAILABLE, "::after", "content")).toBe("none");
    await pickFirstFreeSlot(page, DAYS_AHEAD);
    const picker = `${GRID} [data-slot-view="available"]`;
    await expect(page.locator(picker).first()).toBeVisible();
    expect(await pseudo(page, picker, "::before", "content")).toBe("none");
    expect(await pseudo(page, picker, "::after", "content")).toBe("none");
    await context.close();
  });

  test("TC-523: SITE_FX: màu, viền, chữ, kích thước ô y hệt TOGGLE; ẩn pseudo vẫn đủ chữ", async ({
    browser,
  }) => {
    const read = async (setup: SeasonSetup) => {
      const { page, context } = await openSeasonPage(browser, setup);
      await page.goto(`/venues/${VENUE_SLUG}`);
      await settle(page);
      await expect(
        page.locator(`${GRID} [data-slot-status]:not([data-slot-legend])`).first(),
      ).toBeVisible();
      const cells = await page
        .locator(`${GRID} [data-slot-status]:not([data-slot-legend])`)
        .evaluateAll((els) =>
          els.slice(0, 40).map((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return [
              el.getAttribute("data-slot-status"),
              s.backgroundColor,
              s.borderTopColor,
              s.borderTopWidth,
              s.color,
              s.fontSize,
              Math.round(r.width),
              Math.round(r.height),
            ].join("|");
          }),
        );
      await page.addStyleTag({
        content: `${GRID} *::before, ${GRID} *::after { display: none !important; }`,
      });
      const texts = await page
        .locator(`${GRID} [data-slot-status]:not([data-slot-legend])`)
        .evaluateAll((els) => els.slice(0, 40).map((el) => (el.textContent ?? "").trim()));
      await context.close();
      return { cells, texts };
    };
    const fx = await read({ scope: "SITE_FX" });
    const off = await read({ scope: "TOGGLE" });
    expect(fx.cells).toEqual(off.cells);
    expect(fx.texts.every((t) => t !== "")).toBe(true);
  });

  test("TC-524: SITE_FX: nơ và dải không giao chữ ô; axe sạch", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await expect(page.locator(AVAILABLE).first()).toBeVisible();
    for (const which of ["::before", "::after"] as const) {
      const rect = await pseudoRect(page, AVAILABLE, which);
      expect(rect, which).not.toBeNull();
      for (const text of await textBoxes(page, AVAILABLE))
        expect(overlaps(rect!, text), `${which} giao chữ ô`).toBe(false);
    }
    expect(await axeSerious(page)).toEqual([]);
    await context.close();
  });

  test("TC-525: 375px: SITE_FX vừa màn hình, cao ô bằng TOGGLE", async ({ browser }) => {
    const heights: string[] = [];
    for (const scope of ["TOGGLE", "SITE_FX"] as const) {
      const { page, context } = await openSeasonPage(browser, { scope, width: 375, height: 812 });
      await page.goto(`/venues/${VENUE_SLUG}`);
      await settle(page);
      await expect(page.locator(`${GRID} [data-slot-status]`).first()).toBeVisible();
      await expectNoHorizontalScroll(page, `lưới giờ 375px ${scope}`);
      heights.push(
        await page.locator(`${GRID} [data-slot-status]`).evaluateAll((els) =>
          els
            .slice(0, 40)
            .map((el) => Math.round(el.getBoundingClientRect().height))
            .join(","),
        ),
      );
      await context.close();
    }
    expect(heights[1]).toBe(heights[0]);
  });

  test("TC-526: giảm chuyển động: transition 0 s, vẫn có hình hộp quà", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE_FX",
      role: "customer",
      reducedMotion: true,
    });
    await openVenueFromSearch(page, VENUE);
    await pickFirstFreeSlot(page, DAYS_AHEAD);
    const selected = `${GRID} [data-slot-view="selected"]`;
    await expect(page.locator(selected).first()).toBeVisible();
    expect(Number.parseFloat(await pseudo(page, selected, "::after", "transition-duration"))).toBe(
      0,
    );
    expect(await pseudo(page, selected, "::after", "content")).not.toBe("none");
    await context.close();
  });

  test("TC-527: chú giải dùng cùng hình với ô; lưới Quản lý không có hộp quà", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    const legend = page.locator('[data-slot-legend][data-slot-status="available"]').first();
    await expect(legend).toBeVisible();
    expect(
      await pseudo(page, '[data-slot-legend][data-slot-status="available"]', "::before", "content"),
    ).not.toBe("none");
    await context.close();

    const admin = await openSeasonPage(browser, { scope: "SITE_FX", role: "admin" });
    await admin.page.goto("/admin/bookings");
    await settle(admin.page);
    await expect(admin.page.locator(GRID)).toHaveCount(0);
    await expect(admin.page.locator("[data-slot-status]")).toHaveCount(0);
    await admin.context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-06 mở quà khi đặt sân thành công", () => {
  test.afterEach(cancelTracked);

  test("TC-544, 545: hoạt cảnh ≤ 1,2 s; confetti ≥ 3 s và gỡ ≤ 4,5 s; link bấm được ngay, focus ở tiêu đề, không CLS", async ({
    browser,
  }) => {
    const { page } = await openBooker(browser, { scope: "SITE_FX" });
    // CLS nền: cùng luồng khi TẮT mùa (màn hình thành công thay form có thể tự dịch vài phần nghìn)
    const plain = await openBooker(browser, { mode: "OFF" });
    await pickAndConfirm(plain.page);
    const baseCls = await measureCls(plain.page, async () => {
      await plain.page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
      await expect(plain.page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    });

    await pickAndConfirm(page);
    let toggled = 0;
    const cls = await measureCls(page, async () => {
      await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
      await page.locator("section[data-gift-play]").waitFor();
      toggled = Date.now();
      await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    });
    const link = page.getByRole("link", { name: "Xem đơn của tôi" });
    // TC-545: bấm được ngay: tại tâm nút, phần tử trên cùng chính là link (confetti không chặn)
    const topmost = await link.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit === el || el.contains(hit);
    });
    expect(topmost, "link không bị che").toBe(true);
    expect(
      await confetti(page)
        .first()
        .evaluate((el) => getComputedStyle(el).pointerEvents),
    ).toBe("none");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("booking-result-title");
    await expect(page.getByText(/^Mã đơn #\d+$/)).toBeVisible();
    expect(cls - baseCls, "CLS so với tắt mùa").toBeLessThanOrEqual(0.001);

    // TC-544: thời lượng THẬT của hoạt cảnh (endTime gồm cả độ trễ) ≤ 1,2 s
    const ends = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => {
          const target = (a.effect as KeyframeEffect | null)?.target;
          return (
            target instanceof Element &&
            (target.matches('[data-season-deco="gift-lid"]') ||
              target.matches('[data-season-slot="gift-ticket"]'))
          );
        })
        .map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
    );
    expect(ends.length, "có animation nắp và phiếu").toBeGreaterThanOrEqual(2);
    expect(Math.max(...ends)).toBeLessThanOrEqual(1200);

    // confetti còn ≥ 3 s sau khi bắt đầu, gỡ trong ≤ 4,5 s; chỉ một khoá được ghi
    await expect(confetti(page)).toHaveCount(1);
    await page.waitForTimeout(Math.max(0, 3000 - (Date.now() - toggled)));
    await expect(confetti(page)).toHaveCount(1);
    await expect(confetti(page)).toHaveCount(0, {
      timeout: Math.max(500, 4500 - (Date.now() - toggled)),
    });
    expect(await giftKeys(page)).toHaveLength(1);

    // bấm link chuyển trang đúng
    await link.click();
    await expect(page).toHaveURL(/\/account\/bookings/);
  });

  test("TC-546: F5, quay lại và đặt lại (ALREADY_BOOKED) đều không hoạt cảnh / confetti, khoá không ghi thêm", async ({
    browser,
  }) => {
    const { page } = await openBooker(browser, { scope: "SITE_FX" });
    const created = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/bookings" && r.request().method() === "POST",
    );
    await book(page);
    const booking = ((await (await created).json()) as { data: unknown }).data;
    await expect(confetti(page)).toHaveCount(0, { timeout: 4500 });
    const keys = await giftKeys(page);
    expect(keys).toHaveLength(1);

    // (a) F5
    await page.reload();
    await settle(page);
    await expect(page.locator("[data-gift-play]")).toHaveCount(0);
    await expect(confetti(page)).toHaveCount(0);

    // (b) đi tới đơn của tôi rồi quay lại cùng tab
    await page.goto("/account/bookings");
    await page.goBack();
    await settle(page);
    await expect(page.locator("[data-gift-play]")).toHaveCount(0);
    await expect(confetti(page)).toHaveCount(0);

    // (c) API trả 409 ALREADY_BOOKED kèm đơn đã có (giả bằng route, chọn một ô trống khác để form dùng được):
    // màn hình "đã đặt" hiện ngay, không hoạt cảnh, không confetti
    await mockAlreadyBooked(page, booking);
    await pickAndConfirm(page);
    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByRole("heading", { name: "Bạn đã đặt khung giờ này rồi" })).toBeVisible();
    await expect(page.locator("[data-gift-play]")).toHaveCount(0);
    await expect(confetti(page)).toHaveCount(0);
    expect(await giftKeys(page)).toEqual(keys);
  });

  test("TC-547: đặt định kỳ: hoạt cảnh và confetti một lần, khoá series:<id>; F5 không chạy lại", async ({
    browser,
  }) => {
    const { page } = await openBooker(browser, { scope: "SITE_FX" });
    await openVenueFromSearch(page, "Sân cầu lông Đêm Xanh");
    await pickFirstFreeSlot(page, DAYS_AHEAD);
    await page.getByRole("radio", { name: "Định kỳ hằng tuần" }).click();
    await page.getByLabel("Số tuần").selectOption({ label: "4 tuần" });
    await page.getByRole("button", { name: "Xác nhận đặt 4 buổi" }).click();
    await expect(page.getByRole("heading", { name: "Đặt chuỗi định kỳ thành công" })).toBeVisible();
    await expect(page.locator("section[data-gift-play]")).toHaveCount(1);
    await expect(confetti(page)).toHaveCount(1);
    const keys = await giftKeys(page);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^sfc-confetti:series:\d+$/);
    await expect(confetti(page)).toHaveCount(0, { timeout: 4500 });
    await page.reload();
    await settle(page);
    await expect(page.locator("[data-gift-play]")).toHaveCount(0);
    await expect(confetti(page)).toHaveCount(0);
  });

  test("TC-548: SITE và giảm chuyển động: hộp quà tĩnh, không confetti, không request chunk confetti", async ({
    browser,
  }) => {
    for (const variant of [
      { scope: "SITE" as const },
      { scope: "SITE_FX" as const, reducedMotion: true },
    ]) {
      const { page, requests } = await openBooker(browser, {
        role: "customer",
        ...variant,
      });
      await book(page);
      await expect(page.locator("section[data-gift-play]")).toHaveCount(0);
      await expect(page.locator('[data-season-deco="gift-box"]')).toBeVisible();
      await expect(confetti(page)).toHaveCount(0);
      expect(requests.filter((p) => /season-confetti/.test(p))).toEqual([]);
    }
  });

  test("TC-549: 409 BOOKING_CONFLICT: không hộp quà, không confetti, báo lỗi tiếng Việt, không ghi khoá", async ({
    browser,
  }) => {
    const { page } = await openBooker(browser, { scope: "SITE_FX" });
    await page.route("**/api/bookings", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "BOOKING_CONFLICT", message: "Trùng giờ" } }),
      });
    });
    await pickAndConfirm(page);
    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByText(/Khung giờ này đã có người đặt/).first()).toBeVisible();
    await expect(page.locator("[data-gift-play]")).toHaveCount(0);
    await expect(page.locator('[data-season-deco="gift-box"]')).toHaveCount(0);
    await expect(confetti(page)).toHaveCount(0);
    expect(await giftKeys(page)).toEqual([]);
  });

  test("hộp quà ở 375px không giao tiêu đề kết quả và nút (đơn mới và đã đặt)", async ({
    browser,
  }) => {
    const { page } = await openBooker(browser, {
      scope: "SITE",
      role: "customer",
      width: 375,
      height: 812,
    });
    const created = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/bookings" && r.request().method() === "POST",
    );
    await book(page);
    const booking = ((await (await created).json()) as { data: unknown }).data;
    const parts = ["gift-box", "gift-lid"];
    const check = async (label: string) => {
      const heading = await boxOf(page, "#booking-result-title");
      const buttons = await page
        .locator("section[data-season-slot='success-card'] :is(a, button)")
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          }),
        );
      for (const name of parts) {
        const deco = await boxOf(page, `[data-season-deco="${name}"]`);
        expect(deco, name).not.toBeNull();
        if (heading) expect(overlaps(deco!, heading), `${label}: ${name} giao tiêu đề`).toBe(false);
        for (const b of buttons)
          expect(overlaps(deco!, b), `${label}: ${name} giao nút`).toBe(false);
      }
      await expectNoHorizontalScroll(page, label);
    };
    await check("đơn mới 375px");
    await mockAlreadyBooked(page, booking);
    await pickAndConfirm(page);
    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByRole("heading", { name: "Bạn đã đặt khung giờ này rồi" })).toBeVisible();
    await check("đã đặt 375px");
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-06 vé và minh họa thẻ", () => {
  test("TC-558: holly đầu trang chỉ từ 1024px, không giao nút; không còn account-head", async ({
    browser,
  }) => {
    for (const [width, shown] of [
      [1280, true],
      [800, false],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, {
        scope: "SITE",
        role: "customer",
        width,
        height: 900,
      });
      for (const path of ["/account/bookings", "/account"]) {
        await page.goto(path);
        await settle(page);
        const head = '[data-season-slot="page-head"]';
        await expect(page.locator(head).first()).toBeAttached();
        await expect(page.locator('[data-season-slot="account-head"]')).toHaveCount(0);
        const content = await pseudo(page, head, "::after", "content");
        expect(content !== "none", `${path} ${width}px`).toBe(shown);
        if (shown) {
          expect(await pseudo(page, head, "::after", "height")).toBe("32px");
          const rect = await pseudoRect(page, head, "::after");
          const buttons = await page.locator(`${head} :is(a, button)`).evaluateAll((els) =>
            els.map((el) => {
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
            }),
          );
          for (const b of buttons)
            expect(overlaps(rect!, b), `${path}: holly giao nút`).toBe(false);
        }
      }
      await context.close();
    }
  });

  test("TC-559: tem nằm hẳn trong thẻ, không giao nhãn / nút; thẻ bằng TOGGLE; 375px không cuộn ngang; CLS không tăng", async ({
    browser,
  }) => {
    const booking = await createCustomerBooking(E2E_WEB_URL, ACCOUNTS.customer.file, 6).catch(
      () => null,
    );
    test.skip(!booking, "không còn ô trống để tạo đơn cho test");
    try {
      const card = '[data-season-slot="ticket-body"]';
      const stamp = '[data-season-slot="ticket-stamp"]';
      for (const width of [375, 1280]) {
        const sizes: string[] = [];
        for (const scope of ["TOGGLE", "SITE"] as const) {
          const { page, context } = await openSeasonPage(browser, {
            scope,
            role: "customer",
            width,
            height: 900,
          });
          await page.goto("/account/bookings");
          await expect(page.locator(card).first()).toBeVisible();
          const article = await boxOf(page, card);
          sizes.push(
            `${Math.round(article!.right - article!.left)}x${Math.round(article!.bottom - article!.top)}`,
          );
          if (scope === "SITE") {
            const rect = await pseudoRect(page, stamp, "::after");
            expect(rect, `tem ${width}px`).not.toBeNull();
            expect(rect!.right).toBeLessThanOrEqual(article!.right + 0.5);
            expect(rect!.top).toBeGreaterThanOrEqual(article!.top);
            expect(rect!.bottom).toBeLessThanOrEqual(article!.bottom);
            const others = await page.locator(`${card} :is(button, a)`).evaluateAll((els) =>
              els.map((el) => {
                const r = el.getBoundingClientRect();
                return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
              }),
            );
            for (const box of others)
              expect(overlaps(rect!, box), `tem giao nút / nhãn ${width}px`).toBe(false);
            for (const text of await textBoxes(page, stamp))
              expect(overlaps(rect!, text), `tem giao ngày / giờ ${width}px`).toBe(false);
            await expectNoHorizontalScroll(page, `đơn của tôi ${width}px`);
            const on = await stableCls(page, 5);
            const base = await baselineCls(
              browser,
              { role: "customer", width, height: 900 },
              "/account/bookings",
            );
            expect(
              on.cls - base,
              `CLS ${width}px: bật ${on.cls}, tắt ${base}. Các lần dịch:\n${on.log}`,
            ).toBeLessThanOrEqual(CLS_DATA_PAGE_TOLERANCE);
          }
          await context.close();
        }
        expect(sizes[1], `kích thước thẻ ${width}px`).toBe(sizes[0]);
      }
    } finally {
      await booking?.cleanup();
    }
  });

  test("TC-560: chưa có đơn: rái cá ôm quà, chữ và nút như cũ; ngoài mùa vẫn SVG gốc", async ({
    browser,
  }) => {
    const empty = (page: Page) =>
      page.route("**/api/me/bookings**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ data: [], meta: { page: 1, pageSize: 10, total: 0 } }),
        }),
      );
    const sizes: string[] = [];
    for (const setup of [{ scope: "TOGGLE" as const }, { scope: "SITE" as const }]) {
      const { page, context } = await openSeasonPage(browser, { ...setup, role: "customer" });
      await empty(page);
      await page.goto("/account/bookings");
      await expect(page.locator('[data-tour-state="empty"]')).toBeVisible();
      await expect(page.getByRole("link", { name: /Tìm sân/ }).first()).toBeVisible();
      const box = await boxOf(page, '[data-tour-state="empty"]');
      sizes.push(`${Math.round(box!.bottom - box!.top)}`);
      const slot = page.locator('[data-season-slot="empty-otter-gift"]');
      if (setup.scope === "SITE") {
        await expect(slot).toBeVisible();
        expect(await slot.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
          "otter-gift",
        );
        await expect(slot.locator("svg")).toHaveCSS("visibility", "hidden");
      } else {
        expect(await slot.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
        await expect(slot.locator("svg")).toHaveCSS("visibility", "visible");
      }
      await context.close();
    }
    expect(sizes[1]).toBe(sizes[0]);
  });
});

// ---------------------------------------------------------------------------------------------
const STAFF_PAGES = ["/staff", "/staff/inbox", "/staff/scan", "/staff/tasks"] as const;

test.describe("US-07 khu Nhân viên và Quản lý", () => {
  test("TC-561: đúng 1 holly cao 32 px từ 1024px, ẩn dưới 1024px, không đẩy nội dung", async ({
    browser,
  }) => {
    const targets: Array<[SeasonSetup["role"], string]> = [
      ["admin", "/admin"],
      ...STAFF_PAGES.map((p): [SeasonSetup["role"], string] => ["staff", p]),
    ];
    for (const [role, path] of targets) {
      for (const [width, shown] of [
        [1280, true],
        [800, false],
      ] as const) {
        const { page, context } = await openSeasonPage(browser, {
          scope: "SITE",
          role,
          width,
          height: 900,
        });
        await page.goto(path);
        await settle(page);
        const head = '[data-season-slot="page-head"]';
        await expect(page.locator(head)).toHaveCount(1);
        const content = await pseudo(page, head, "::after", "content");
        expect(content !== "none", `${role} ${path} ${width}px`).toBe(shown);
        if (shown) expect(await pseudo(page, head, "::after", "height")).toBe("32px");
        const on = await stableCls(page, 5);
        const base = await baselineCls(browser, { role, width, height: 900 }, path);
        expect(
          on.cls - base,
          `CLS ${role} ${path} ${width}px: bật ${on.cls}, tắt ${base}. Các lần dịch:\n${on.log}`,
        ).toBeLessThanOrEqual(CLS_DATA_PAGE_TOLERANCE);
        await context.close();
      }
    }
  });

  test("TC-562: Hộp thư và Việc của tôi khi rỗng: minh họa empty-gift ≤ 120 px phía trên chữ", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", role: "staff" });
    await page.route("**/api/staff/inbox/conversations**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [],
          meta: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        }),
      }),
    );
    await page.route("**/api/staff/tasks", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { ASSIGNED: [], IN_PROGRESS: [], DONE: [], doneTotal: 0, doneLimit: 20 },
          meta: { serverTime: new Date().toISOString() },
        }),
      }),
    );
    for (const path of ["/staff/inbox", "/staff/tasks"]) {
      await page.goto(path);
      const slot = page.locator('[data-season-slot="empty-gift"]');
      await expect(slot, path).toBeVisible();
      const box = await boxOf(page, '[data-season-slot="empty-gift"]');
      expect(box!.bottom - box!.top, path).toBeLessThanOrEqual(120);
      const text = await boxOf(page, '[data-tour-state="empty"] p');
      expect(box!.bottom, path).toBeLessThanOrEqual(text!.top + 0.5);
    }
    await context.close();
  });

  test("TC-563: SITE_FX Sáng và Tối: không minh họa trong lịch / Kanban / camera, không tuyết, không animation minh họa, 375px không cuộn ngang", async ({
    browser,
  }) => {
    const targets: Array<[SeasonSetup["role"], string]> = [
      ["admin", "/admin"],
      ["admin", "/admin/calendar"],
      ["admin", "/admin/tasks"],
      ...STAFF_PAGES.map((p): [SeasonSetup["role"], string] => ["staff", p]),
    ];
    for (const dark of [false, true]) {
      for (const [role, path] of targets) {
        const { page, context } = await openSeasonPage(browser, {
          scope: "SITE_FX",
          role,
          dark,
          width: 375,
          height: 812,
        });
        await page.goto(path);
        await settle(page);
        const label = `${role} ${path} ${dark ? "Tối" : "Sáng"}`;
        // Vùng dữ liệu: bảng lịch, Kanban, lưới, danh sách, camera: không phần tử trang trí nào hiện
        const decoInData = await page
          .locator('table, [role="grid"], [role="list"], ul, video')
          .evaluateAll(
            (els) =>
              els.filter((el) => el.querySelector('[data-season-deco], [data-season-part="noel"]'))
                .length,
          );
        expect(decoInData, `${label}: trang trí trong vùng dữ liệu`).toBe(0);
        await expect(page.locator("[data-season-snow]"), `${label}: tuyết`).toHaveCount(0);
        const animated = await page.evaluate(
          () =>
            document.getAnimations().filter((a) => {
              const target = (a.effect as KeyframeEffect | null)?.target;
              return (
                target instanceof Element &&
                target.closest('[data-season-slot="page-head"]') &&
                (a.effect as KeyframeEffect).pseudoElement
              );
            }).length,
        );
        expect(animated, `${label}: animation của minh họa`).toBe(0);
        await expectNoHorizontalScroll(page, label);
        await context.close();
      }
    }
  });

  test("TC-564: ngoài mùa / TOGGLE: không minh họa, 0 request /themes/", async ({ browser }) => {
    const variants: SeasonSetup[] = [{ mode: "OFF" }, { scope: "TOGGLE" }];
    for (const variant of variants) {
      for (const [role, path] of [
        ["admin", "/admin"],
        ["staff", "/staff"],
        ["staff", "/staff/inbox"],
        ["staff", "/staff/scan"],
        ["staff", "/staff/tasks"],
      ] as const) {
        const { page, context, requests } = await openSeasonPage(browser, { ...variant, role });
        await page.goto(path);
        await settle(page);
        const label = `${JSON.stringify(variant)} ${path}`;
        expect(await visibleDecoCount(page), `${label}: phần tử trang trí hiện`).toBe(0);
        const head = '[data-season-slot="page-head"]';
        if ((await page.locator(head).count()) > 0)
          expect(await pseudo(page, head, "::after", "content"), label).toBe("none");
        expect(
          requests.filter((p) => p.startsWith("/themes/")),
          label,
        ).toEqual([]);
        await context.close();
      }
    }
  });

  test("TC-565: sai quyền: Khách mở /staff và /admin, NV-A mở /admin vẫn bị chặn, không lộ minh họa", async ({
    browser,
  }) => {
    for (const [role, path] of [
      ["customer", "/staff"],
      ["customer", "/admin"],
      ["staff", "/admin"],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, { scope: "SITE", role });
      await page.goto(path);
      await settle(page);
      const label = `${role} ${path}`;
      const area = path.startsWith("/admin") ? /^\/admin/ : /^\/staff/;
      const stayed = area.test(new URL(page.url()).pathname);
      // Chuyển hướng đi chỗ khác, hoặc ở lại nhưng không có đầu trang trang trí của khu bị chặn
      if (stayed) {
        await expect(page.locator('[data-season-slot="page-head"]'), label).toHaveCount(0);
        await expect(page.locator('[data-season-slot="empty-gift"]'), label).toHaveCount(0);
      }
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-08 xem trước chỉ trong tab", () => {
  async function preview(browser: Browser, scope: "SITE" | "SITE_FX") {
    const opened = await openSeasonPage(browser, {
      role: "admin",
      mode: "AUTO",
      scope: "TOGGLE",
      now: MAR_15,
    });
    await opened.page.goto("/admin/settings");
    const card = opened.page.getByRole("form", { name: "Noel" });
    await card.locator(`input[name="scope"][value="${scope}"]`).check();
    await card.getByRole("button", { name: "Xem trước" }).click();
    await expect(html(opened.page)).toHaveAttribute("data-season-preview");
    return opened;
  }

  test("TC-567: xem trước SITE: có phần SITE, không ô giờ hộp quà, không chuyển cảnh 0,6 s", async ({
    browser,
  }) => {
    const { page, context } = await preview(browser, "SITE");
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-season-scope", "site");
    expect(
      await page
        .locator('[data-season-deco="hero-scene"] [data-season-deco="hero-day"]')
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await expect(page.locator(AVAILABLE).first()).toBeVisible();
    expect(await pseudo(page, AVAILABLE, "::before", "content")).toBe("none");
    expect(await pseudo(page, AVAILABLE, "::after", "content")).toBe("none");
    await expect(page.locator("[data-season-confetti]")).toHaveCount(0);
    await context.close();
  });

  test("TC-568: xem trước SITE_FX: có ô giờ hộp quà, chuyển cảnh 0,6 s; tab độc lập không bị ảnh hưởng", async ({
    browser,
  }) => {
    const { page, context } = await preview(browser, "SITE_FX");
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-season-scope", "site_fx");
    expect(
      await page
        .locator('[data-season-deco="hero-scene"] [data-season-deco="hero-day"]')
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0.6s");
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await expect(page.locator(AVAILABLE).first()).toBeVisible();
    expect(await pseudo(page, AVAILABLE, "::before", "content")).not.toBe("none");

    // Tab độc lập (nhập URL): không bị ảnh hưởng (Q21)
    const independent = await context.newPage();
    await independent.clock.setFixedTime(MAR_15);
    await independent.goto("/");
    await expect(html(independent)).not.toHaveAttribute("data-season-preview");
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("Khung thiệp QR (đợt 1) không đè chữ quanh hộp thoại", () => {
  test("TC-553: hộp ::after của khung QR không giao mô tả phía trên và dòng hết hạn phía dưới (375 / 1280 px)", async ({
    browser,
  }) => {
    const booking = await createCustomerBooking(E2E_WEB_URL, ACCOUNTS.customer.file, 5).catch(
      () => null,
    );
    test.skip(!booking, "không còn ô trống để tạo đơn cho test");
    try {
      for (const width of [375, 1280]) {
        const { page, context } = await openSeasonPage(browser, {
          scope: "SITE",
          role: "customer",
          width,
          height: 900,
        });
        await page.goto("/account/bookings");
        await page
          .getByRole("button", { name: `Mã check-in đơn ${booking!.code}` })
          .first()
          .click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByTestId("check-in-code-text")).toBeVisible();
        const frame = await dialog.locator('[data-season-slot="qr-frame"]').evaluate((el) => {
          const s = getComputedStyle(el, "::after");
          const r = el.getBoundingClientRect();
          const inset = Number.parseFloat(s.top);
          return {
            left: r.left + inset,
            top: r.top + inset,
            right: r.right - inset,
            bottom: r.bottom - inset,
          };
        });
        const rectOf = async (text: string | RegExp): Promise<Box> => {
          const b = await dialog.getByText(text).first().boundingBox();
          return { left: b!.x, top: b!.y, right: b!.x + b!.width, bottom: b!.y + b!.height };
        };
        const description = await rectOf("Đưa mã này cho nhân viên quét");
        const expiry = await rectOf(/^Dùng được đến/);
        // Hai góc nhô (trái-trên, phải-dưới) là các ô 32 x 32 ngoài khung
        const corners: Box[] = [
          { left: frame.left, top: frame.top, right: frame.left + 32, bottom: frame.top + 32 },
          {
            left: frame.right - 32,
            top: frame.bottom - 32,
            right: frame.right,
            bottom: frame.bottom,
          },
        ];
        for (const corner of corners) {
          expect(overlaps(corner, description), `${width}px: góc giao mô tả`).toBe(false);
          expect(overlaps(corner, expiry), `${width}px: góc giao dòng hết hạn`).toBe(false);
        }
        expect(
          await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
          `${width}px: hộp thoại không cuộn ngang`,
        ).toBe(true);
        await context.close();
      }
    } finally {
      await booking?.cleanup();
    }
  });
});

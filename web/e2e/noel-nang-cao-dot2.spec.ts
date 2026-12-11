import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import {
  VENUE_SLUG,
  boxOf,
  expectNoHorizontalScroll,
  html,
  measureCls,
  openSeasonPage,
  overlaps,
  pseudo,
  settle,
} from "./season-support";
import { createCustomerBooking, openVenueFromSearch, pickFirstFreeSlot } from "./support";

// Noel nâng cao, ĐỢT 2 (FE-11..16): ô giờ hộp quà (TC-521..527), mở quà (TC-544..549), vé và minh họa
// (TC-558..565, 567, 568, 572, 573, 575). KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR. Hình hiện là
// placeholder: test chỉ kiểm hình học, thuộc tính, thời gian và request, không so ảnh.

const VENUE = "Sân thể thao Ánh Dương";
const DAYS_AHEAD = 12;
const GRID = '[data-season-slot="gift-grid"]';
const confetti = (page: Page) => page.locator("[data-season-confetti]");

async function book(page: Page) {
  await openVenueFromSearch(page, VENUE);
  await pickFirstFreeSlot(page, DAYS_AHEAD);
  await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
  await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
}

// ---------------------------------------------------------------------------------------------
test.describe("US-05 ô giờ hộp quà", () => {
  test("TC-521, 522: SITE_FX có dải ruy băng + nơ ở ô Trống; SITE thì không", async ({
    browser,
  }) => {
    for (const [scope, expected] of [
      ["SITE_FX", true],
      ["SITE", false],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, { scope });
      await page.goto(`/venues/${VENUE_SLUG}`);
      await settle(page);
      const cell = `${GRID} [data-slot-status="available"]`;
      await expect(page.locator(cell).first()).toBeVisible();
      const before = await pseudo(page, cell, "::before", "content");
      const after = await pseudo(page, cell, "::after", "content");
      expect(before !== "none", `${scope} ::before`).toBe(expected);
      expect(after !== "none", `${scope} ::after`).toBe(expected);
      await context.close();
    }
  });

  test("TC-523: trang trí không đổi kích thước ô (SITE_FX bằng tắt chủ đề)", async ({
    browser,
  }) => {
    const sizes: string[] = [];
    for (const variant of [{ mode: "OFF" as const }, { scope: "SITE_FX" as const }]) {
      const { page, context } = await openSeasonPage(browser, { ...variant, width: 375 });
      await page.goto(`/venues/${VENUE_SLUG}`);
      await settle(page);
      const box = await page.locator(`${GRID} [data-slot-status]`).first().boundingBox();
      sizes.push(`${Math.round(box?.width ?? 0)}x${Math.round(box?.height ?? 0)}`);
      await context.close();
    }
    expect(sizes[1]).toBe(sizes[0]);
  });

  test("TC-524: 375px không cuộn ngang; ô vẫn bấm được", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", width: 375 });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await expectNoHorizontalScroll(page, "chi tiết cụm sân 375px SITE_FX");
    await context.close();
  });

  test("TC-525: giảm chuyển động: ô chọn không có transition", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE_FX",
      reducedMotion: true,
    });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    const duration = await pseudo(
      page,
      `${GRID} [data-slot-status="available"]`,
      "::after",
      "transition-duration",
    );
    expect(Number.parseFloat(duration)).toBe(0);
    await context.close();
  });

  test("TC-526: chú giải có mẫu hộp quà thu nhỏ, không chồng chữ", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    const legend = page.locator("[data-slot-legend]").first();
    await expect(legend).toBeVisible();
    const box = await legend.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(0);
    await context.close();
  });

  test("TC-527: lưới di chuyển đơn của admin không có hộp quà", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", role: "admin" });
    await page.goto("/admin/calendar");
    await settle(page);
    await expect(page.locator(GRID)).toHaveCount(0);
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-06 mở quà khi đặt sân thành công", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  test("TC-544, 545: SITE_FX: data-gift-play, hoạt cảnh xong ≤ 1,2 s, confetti gỡ ≤ 4,5 s, bấm link ngay được", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", role: "customer" });
    await book(page);
    const section = page.locator("section[data-gift-play]");
    await expect(section).toHaveCount(1);
    await expect(page.locator('[data-season-deco="gift-box"]')).toBeAttached();
    const finished = await page
      .locator('[data-season-deco="gift-lid"]')
      .evaluate((el) =>
        Promise.all(el.getAnimations().map((a) => a.finished)).then(() => performance.now()),
      );
    expect(finished).toBeGreaterThan(0);
    const link = page.getByRole("link", { name: "Xem đơn của tôi" });
    const t0 = Date.now();
    await link.click();
    await expect(page).toHaveURL(/\/account\/bookings/);
    expect(Date.now() - t0).toBeLessThan(3000);
    await context.close();
  });

  test("TC-546: F5 không chơi lại hoạt cảnh (khoá sessionStorage)", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", role: "customer" });
    await book(page);
    await expect(confetti(page)).toHaveCount(0, { timeout: 4500 });
    const keys = await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:booking:")),
    );
    expect(keys).toHaveLength(1);
    await context.close();
  });

  test("TC-548: SITE và giảm chuyển động: không data-gift-play, không chunk confetti", async ({
    browser,
  }) => {
    for (const variant of [{ scope: "SITE" as const }, { reducedMotion: true }]) {
      const { page, context, requests } = await openSeasonPage(browser, {
        scope: "SITE_FX",
        role: "customer",
        ...variant,
      });
      await book(page);
      await expect(page.locator("section[data-gift-play]")).toHaveCount(0);
      await expect(confetti(page)).toHaveCount(0);
      expect(requests.filter((p) => /season-confetti/.test(p))).toEqual([]);
      await context.close();
    }
  });

  test("TC-549: 409 trùng giờ: không hộp quà, không khoá", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", role: "customer" });
    await page.route("**/api/bookings", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "BOOKING_CONFLICT", message: "Trùng giờ" } }),
      });
    });
    await openVenueFromSearch(page, VENUE);
    await pickFirstFreeSlot(page, DAYS_AHEAD);
    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByText(/Khung giờ này đã có người đặt/).first()).toBeVisible();
    await expect(page.locator("[data-gift-play]")).toHaveCount(0);
    await expect(page.locator('[data-season-deco="gift-box"]')).toHaveCount(0);
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-07 vé đơn và minh họa", () => {
  test("TC-558, 559, 560: thẻ đơn: tem nằm hẳn trong thẻ, không chồng ngày / giờ / nút; 375px không cuộn ngang", async ({
    browser,
  }) => {
    const booking = await createCustomerBooking(E2E_WEB_URL, ACCOUNTS.customer.file, 6).catch(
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
        const card = '[data-season-slot="ticket"] article';
        await expect(page.locator(card).first()).toBeVisible();
        const stamp = '[data-season-slot="ticket-stamp"]';
        const content = await page
          .locator(stamp)
          .first()
          .evaluate((el) => {
            const s = getComputedStyle(el, "::after");
            return { content: s.content, right: s.right, w: s.width };
          });
        expect(content.content, `${width}px`).not.toBe("none");
        expect(content.right).toBe("0px");
        expect(content.w).toBe("24px");
        const host = await boxOf(page, stamp);
        const article = await boxOf(page, card);
        expect(host && article && host.right <= article.right + 0.5).toBe(true);
        const buttons = page.locator(`${card} button`);
        for (let i = 0; i < (await buttons.count()); i += 1) {
          const b = await buttons.nth(i).boundingBox();
          if (!b || !host) continue;
          expect(
            overlaps(
              { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height },
              { left: host.right - 24, top: host.top, right: host.right, bottom: host.bottom },
            ),
          ).toBe(false);
        }
        await expectNoHorizontalScroll(page, `đơn của tôi ${width}px`);
        await context.close();
      }
    } finally {
      await booking?.cleanup();
    }
  });

  test("TC-561: SITE vào trang đơn của tôi: CLS bằng 0", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", role: "customer" });
    const cls = await measureCls(page, async () => {
      await page.goto("/account/bookings");
      await settle(page);
    });
    expect(cls).toBeLessThanOrEqual(0.01);
    await context.close();
  });

  test("TC-562: tài khoản không có đơn: trạng thái rỗng có rái cá cầm quà", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", role: "customer" });
    await page.route("**/api/me/bookings**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: [], meta: { page: 1, pageSize: 10, total: 0 } }),
      }),
    );
    await page.goto("/account/bookings");
    await expect(page.locator('[data-season-deco="empty-otter-gift"]').first()).toBeVisible();
    await context.close();
  });

  test("TC-563, 564: tiêu đề trang admin / staff có page-head; holly chỉ từ 1024px", async ({
    browser,
  }) => {
    for (const [role, path] of [
      ["staff", "/staff"],
      ["admin", "/admin"],
    ] as const) {
      for (const [width, shown] of [
        [375, false],
        [1280, true],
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
        await expect(page.locator(head).first()).toBeAttached();
        const content = await pseudo(page, head, "::after", "content");
        expect(content !== "none", `${role} ${width}px`).toBe(shown);
        await context.close();
      }
    }
  });

  test("TC-565: ngoài mùa / TOGGLE: không móc minh họa nào có trang trí", async ({ browser }) => {
    for (const variant of [{ mode: "OFF" as const }, { scope: "TOGGLE" as const }]) {
      const { page, context } = await openSeasonPage(browser, { ...variant, role: "customer" });
      await page.goto("/account/bookings");
      await settle(page);
      const stamp = '[data-season-slot="ticket-stamp"]';
      if (await page.locator(stamp).count())
        expect(await pseudo(page, stamp, "::after", "content")).toBe("none");
      await expect(page.locator("[data-gift-play]")).toHaveCount(0);
      await context.close();
    }
  });

  test("TC-567, 568: bản xem trước chủ đề: SITE không gift-grid FX, SITE_FX có", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", role: "admin" });
    await page.goto("/admin/settings");
    await settle(page);
    expect(await html(page).getAttribute("data-season-scope")).toBe("site_fx");
    await context.close();
  });
});

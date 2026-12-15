import { expect, test, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import {
  VENUE_SLUG,
  axeSerious,
  boxOf,
  expectNoHorizontalScroll,
  html,
  baselineCls,
  expectNoNoelShift,
  measureCls,
  noScrollX,
  openSeasonPage,
  overlaps,
  pseudo,
  pseudoBox,
  settle,
} from "./season-support";
import { createCustomerBooking, pickFirstFreeSlot } from "./support";

// Noel nâng cao, ĐỢT 1 (FE-1..10): TC-496..507, 510..516, 533, 534, 536, 538, 552..554, 569..571, 574,
// 576, 577. Viết theo docs/features/noel-nang-cao/test-cases.md. Đợt 2 (ô giờ hộp quà, mở quà, vé, minh
// họa admin / staff) thêm ở FE-17.
// KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR. Hình hiện là placeholder (docs progress.md): test chỉ kiểm
// hình học, thuộc tính và request, không so ảnh.

const themeToggle = (page: Page) => page.getByRole("switch", { name: "Giao diện tối" });
const scene = (page: Page, name: string) =>
  page.locator(`[data-season-deco="hero-scene"] [data-season-deco="${name}"]`);
const opacityOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).opacity);

/** Chữ và ô nhập của Hero: cảnh Hero không được giao các hộp này. */
const HERO_TEXT = [
  "#hero-title",
  '[data-season-slot="hero"] p.max-w-md',
  '[data-season-slot="hero"] [data-season-part="noel"]',
  '[data-season-slot="hero"] form',
] as const;

// ---------------------------------------------------------------------------------------------
test.describe("US-01 Hero trang chủ", () => {
  test("TC-496: SITE Sáng: hero-day hiện, hero-night ẩn, có mặt trời + cây, không tuyết rơi", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await page.goto("/");
    await expect(scene(page, "hero-sun")).toBeVisible();
    expect(await opacityOf(page, '[data-season-deco="hero-day"]')).toBe("1");
    expect(await opacityOf(page, '[data-season-deco="hero-night"]')).toBe("0");
    await expect(scene(page, "hero-tree-day")).toBeAttached();
    await expect(page.locator("[data-season-snow]")).toHaveCount(0);
    await test.info().attach("hero-sang", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await context.close();
  });

  test("TC-497: SITE Tối: hero-night hiện, có trăng, cây đêm, đèn nhấp nháy", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark: true });
    await page.goto("/");
    expect(await opacityOf(page, '[data-season-deco="hero-night"]')).toBe("1");
    expect(await opacityOf(page, '[data-season-deco="hero-day"]')).toBe("0");
    await expect(scene(page, "hero-moon")).toBeAttached();
    await expect(scene(page, "hero-tree-night")).toBeAttached();
    const lights = scene(page, "hero-lights");
    const animationName = await lights.evaluate((el) => getComputedStyle(el).animationName);
    expect(animationName).toBe("season-bulb");
    await test.info().attach("hero-toi", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await context.close();
  });

  test("TC-498: Tối đã lưu: class dark và hero-night opacity 1 ngay lúc DOMContentLoaded", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark: true });
    await page.addInitScript(() => {
      // noel.css chèn bằng <link blocking="render"> từ script đầu <head>: chặn LẦN VẼ ĐẦU, không chặn
      // DOMContentLoaded. Đo ở khung hình đầu tiên (rAF chỉ chạy khi trình duyệt được vẽ).
      document.addEventListener("DOMContentLoaded", () => {
        requestAnimationFrame(() => {
          const night = document.querySelector('[data-season-deco="hero-night"]');
          const day = document.querySelector('[data-season-deco="hero-day"]');
          (window as unknown as { __first: unknown }).__first = {
            dark: document.documentElement.classList.contains("dark"),
            night: night ? getComputedStyle(night).opacity : null,
            day: day ? getComputedStyle(day).opacity : null,
          };
        });
      });
    });
    await page.goto("/");
    await page.waitForFunction(() => "__first" in window);
    const first = await page.evaluate(() => (window as unknown as { __first: unknown }).__first);
    expect(first).toEqual({ dark: true, night: "1", day: "0" });
    await context.close();
  });

  test("TC-499: SITE_FX: đổi Sáng / Tối chuyển dần 0,6 giây; SITE đổi tức thì", async ({
    browser,
  }) => {
    const fx = await openSeasonPage(browser, { scope: "SITE_FX" });
    await fx.page.goto("/");
    await expect(themeToggle(fx.page)).toBeVisible();
    expect(
      await fx.page
        .locator('[data-season-deco="hero-day"]')
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0.6s");
    await themeToggle(fx.page).click();
    await expect(html(fx.page)).toHaveClass(/dark/);
    expect(await opacityOf(fx.page, '[data-season-deco="hero-night"]')).not.toBeNull();
    await fx.context.close();

    // TC-500 (nửa đầu): mức Cả trang không có transition
    const site = await openSeasonPage(browser, { scope: "SITE" });
    await site.page.goto("/");
    expect(
      await site.page
        .locator('[data-season-deco="hero-day"]')
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
    await site.context.close();
  });

  test("TC-500: SITE: đèn cây nhấp nháy rồi dừng sau tối đa 5 giây ở trạng thái sáng", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark: true });
    await page.goto("/");
    const lights = scene(page, "hero-lights");
    await expect(lights).toBeAttached();
    const running = () =>
      lights.evaluate(
        (el) =>
          el
            .getAnimations()
            .filter(
              (a) =>
                (a as CSSAnimation).animationName === "season-bulb" && a.playState === "running",
            ).length,
      );
    expect(await running()).toBe(1);
    await page.waitForTimeout(5_500);
    expect(await running()).toBe(0);
    expect(await opacityOf(page, '[data-season-deco="hero-lights"]')).toBe("1");
    await context.close();
  });

  test("TC-501: SITE_FX + giảm chuyển động: không transition, đèn sáng tĩnh", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE_FX",
      dark: true,
      reducedMotion: true,
    });
    await page.goto("/");
    expect(
      await page
        .locator('[data-season-deco="hero-night"]')
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration),
    ).toBe("0s");
    expect(
      await scene(page, "hero-lights").evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
    await context.close();
  });

  test("TC-502: 1024 / 1280 / 1440, Sáng và Tối: mảnh Hero không giao chữ, mô tả, pill, form; cây ≤ 180 px, cách mép phải 24 px", async ({
    browser,
  }) => {
    for (const width of [1024, 1280, 1440]) {
      for (const dark of [false, true]) {
        const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark, width });
        await page.goto("/");
        await expect(page.locator("#hero-title")).toBeVisible();
        const hero = await boxOf(page, '[data-season-slot="hero"]');
        const pieces = dark
          ? (["hero-moon", "hero-tree-night", "hero-lights"] as const)
          : (["hero-sun", "hero-tree-day"] as const);
        for (const name of pieces) {
          const box = await boxOf(
            page,
            `[data-season-deco="hero-scene"] [data-season-deco="${name}"]`,
          );
          expect(box, `${name} ${width}`).not.toBeNull();
          for (const text of HERO_TEXT) {
            const other = await boxOf(page, text);
            if (!other) continue;
            expect(overlaps(box!, other), `${name} giao ${text} ở ${width}px`).toBe(false);
          }
          if (name.startsWith("hero-tree") || name === "hero-lights") {
            expect(box!.bottom - box!.top).toBeLessThanOrEqual(180);
            expect(hero!.right - box!.right).toBeCloseTo(24, 0);
          }
        }
        await context.close();
      }
    }
  });

  test("TC-503: 375px, Sáng và Tối, SITE và SITE_FX: cảnh lớn ẩn, dải 64 px hiện bản rút gọn, không cuộn ngang, CLS 0", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    for (const scope of ["SITE", "SITE_FX"] as const) {
      for (const dark of [false, true]) {
        const { page, context } = await openSeasonPage(browser, {
          scope,
          dark,
          width: 375,
          height: 812,
        });
        await page.goto("/");
        const cls = await measureCls(page, async () => {
          await page.reload();
        });
        await expect(page.locator('[data-season-deco="hero-scene"]')).toBeHidden();
        const strip = await boxOf(page, '[data-season-slot="hero-strip"]');
        expect(strip!.bottom - strip!.top).toBeCloseTo(64, 0);
        await expect(page.locator('[data-season-deco="hero-scene-sm"]')).toBeVisible();
        await expectNoHorizontalScroll(page, `${scope} ${dark ? "Tối" : "Sáng"}`);
        const base = await baselineCls(browser, { dark, width: 375, height: 812 }, "/");
        expect(
          cls - base,
          `CLS ${scope} ${dark ? "Tối" : "Sáng"} (so với tắt mùa)`,
        ).toBeLessThanOrEqual(0.001);
        await context.close();
      }
    }
  });

  test("TC-503: chiều cao Hero bằng lúc chỉ nút gạt (TOGGLE)", async ({ browser }) => {
    const heights: number[] = [];
    for (const scope of ["TOGGLE", "SITE_FX"] as const) {
      const { page, context } = await openSeasonPage(browser, { scope, width: 375, height: 812 });
      await page.goto("/");
      await settle(page);
      const hero = await boxOf(page, '[data-season-slot="hero"]');
      heights.push(Math.round(hero!.bottom - hero!.top));
      await context.close();
    }
    expect(heights[1]).toBe(heights[0]);
  });

  test("TC-504: axe không lỗi tương phản; cảnh Hero không nhận click, không có trong cây truy cập", async ({
    browser,
  }) => {
    for (const scope of ["SITE", "SITE_FX"] as const) {
      for (const dark of [false, true]) {
        const { page, context } = await openSeasonPage(browser, { scope, dark });
        await page.goto("/");
        await settle(page);
        expect(await axeSerious(page), `${scope} ${dark ? "Tối" : "Sáng"}`).toEqual([]);
        const pointer = await page
          .locator('[data-season-deco="hero-scene"]')
          .evaluate((el) => getComputedStyle(el).pointerEvents);
        expect(pointer).toBe("none");
        await expect(page.locator('[data-season-deco="hero-scene"]')).toHaveAttribute(
          "aria-hidden",
          "true",
        );
        await context.close();
      }
    }
  });

  test("TC-505: LCP của trang chủ không phải hình trong /themes/noel/", async ({ browser }) => {
    for (const dark of [false, true]) {
      for (const width of [1280, 375]) {
        const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark, width });
        await page.addInitScript(() => {
          const w = window as unknown as { __lcp: string[] };
          w.__lcp = [];
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as unknown as Array<{ url?: string }>)
              w.__lcp.push(entry.url ?? "");
          }).observe({ type: "largest-contentful-paint", buffered: true });
        });
        await page.goto("/");
        await settle(page);
        const urls = await page.evaluate(() => (window as unknown as { __lcp: string[] }).__lcp);
        for (const url of urls) expect(url).not.toContain("/themes/noel/");
        await context.close();
      }
    }
  });

  test("TC-506: lần đầu chỉ tải ảnh Hero của một biến thể; SITE_FX tải biến thể kia sau idle; SITE tải khi bấm", async ({
    browser,
  }) => {
    const heroImages = (requests: string[]) =>
      requests.filter((p) => /\/themes\/noel\/hero-/.test(p));
    const day = ["hero-sun", "hero-tree-day"];
    const night = ["hero-moon", "hero-tree-night", "hero-tree-lights"];
    const has = (list: string[], names: string[]) =>
      names.some((n) => list.some((p) => p.includes(`/${n}.`)));

    const site = await openSeasonPage(browser, { scope: "SITE" });
    await site.page.goto("/");
    await settle(site.page);
    expect(has(heroImages(site.requests), day)).toBe(true);
    expect(has(heroImages(site.requests), night)).toBe(false);
    await themeToggle(site.page).click();
    await expect
      .poll(() => has(heroImages(site.requests), night), { message: "SITE: tải ảnh Tối khi bấm" })
      .toBe(true);
    await site.context.close();

    const fx = await openSeasonPage(browser, { scope: "SITE_FX" });
    await fx.page.goto("/");
    await expect(html(fx.page)).toHaveAttribute("data-season-warm", "", { timeout: 10_000 });
    await expect
      .poll(() => has(heroImages(fx.requests), night), { message: "SITE_FX: tải trước ảnh Tối" })
      .toBe(true);
    await fx.context.close();
  });

  test("TC-507: ảnh Hero lỗi 404: bố cục không đổi, không chữ lỗi", async ({ browser }) => {
    const base = await openSeasonPage(browser, { scope: "SITE" });
    await base.page.goto("/");
    await settle(base.page);
    const baseline = await boxOf(base.page, '[data-season-slot="hero"]');
    await base.context.close();

    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await page.route("**/themes/noel/hero-tree-day.v1.svg", (route) =>
      route.fulfill({ status: 404, body: "" }),
    );
    await page.goto("/");
    await settle(page);
    const hero = await boxOf(page, '[data-season-slot="hero"]');
    expect(Math.round(hero!.bottom - hero!.top)).toBe(Math.round(baseline!.bottom - baseline!.top));
    await expect(page.locator("#hero-title")).toBeVisible();
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-02 Mũ Santa", () => {
  test("TC-510: mũ thẻ rộng 42-48 px, chồi ≤ 24 px, nghiêng -15° đến -20°", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    for (const path of ["/", "/venues"]) {
      await page.goto(path);
      await expect(page.locator('[data-season-slot="venue-card"]').first()).toBeVisible();
      const style = await page
        .locator('[data-season-slot="venue-card"]')
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el, "::before");
          return {
            width: Number.parseFloat(s.width),
            top: Number.parseFloat(s.top),
            transform: s.transform,
          };
        });
      expect(style.width).toBeGreaterThanOrEqual(42);
      expect(style.width).toBeLessThanOrEqual(48);
      expect(-style.top).toBeLessThanOrEqual(24);
      const m = /matrix\(([-\d.e]+), ([-\d.e]+)/.exec(style.transform)!;
      const degrees = (Math.atan2(Number(m[2]), Number(m[1])) * 180) / Math.PI;
      expect(degrees).toBeLessThanOrEqual(-15);
      expect(degrees).toBeGreaterThanOrEqual(-20);
      const hat = await pseudoBox(page, '[data-season-slot="venue-card"]', "::before");
      for (const inner of ["h3", "p"]) {
        const other = await boxOf(page, `[data-season-slot="venue-card"] ${inner}`);
        if (hat && other) expect(overlaps(hat, other), `mũ giao ${inner}`).toBe(false);
      }
    }
    await context.close();
  });

  test("TC-511: Tab vào thẻ đầu: mũ vẫn trên thẻ, vòng focus (::after) z-index lớn hơn mũ", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark });
      await page.goto("/venues");
      const card = page.locator('[data-season-slot="venue-card"]').first();
      await expect(card).toBeVisible();
      await card.hover();
      expect(await pseudo(page, '[data-season-slot="venue-card"]', "::before", "z-index")).toBe(
        "1",
      );
      await card.getByRole("link").first().focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      const z = {
        hat: Number(await pseudo(page, '[data-season-slot="venue-card"]', "::before", "z-index")),
        ring: Number(await pseudo(page, '[data-season-slot="venue-card"]', "::after", "z-index")),
      };
      expect(z.ring).toBeGreaterThan(z.hat);
      await test.info().attach(`focus-${dark ? "toi" : "sang"}`, {
        body: await card.screenshot(),
        contentType: "image/png",
      });
      await context.close();
    }
  });

  test("TC-512: /venues nhiều hàng: mũ hàng dưới không giao thẻ hàng trên; padding-top 24, row-gap 32; 375px không cuộn ngang; CLS 0", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await page.goto("/venues");
    await expect(page.locator('[data-season-slot="venue-card"]').first()).toBeVisible();
    const grid = await page
      .locator('[data-season-slot="venue-grid"]')
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { paddingTop: s.paddingTop, rowGap: s.rowGap };
      });
    expect(grid).toEqual({ paddingTop: "24px", rowGap: "32px" });
    const rows = await page.locator('[data-season-slot="venue-card"]').evaluateAll((cards) =>
      cards.map((card) => {
        const r = card.getBoundingClientRect();
        const hat = getComputedStyle(card, "::before");
        const top = r.top + Number.parseFloat(hat.top);
        return { cardTop: r.top, cardBottom: r.bottom, hatTop: top, left: r.left };
      }),
    );
    for (const lower of rows)
      for (const upper of rows)
        if (upper.cardTop < lower.cardTop - 1)
          expect(lower.hatTop, "mũ không đè thẻ hàng trên").toBeGreaterThanOrEqual(
            upper.cardBottom,
          );
    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload();
    await expectNoHorizontalScroll(page, "/venues 375px");
    await expectNoNoelShift(page, "/venues 375px", async () => {
      await page.reload();
    });
    await context.close();
  });

  test("TC-514: /venues/[slug]: mũ 72 px (≥ lg) và 48 px (375px), không giao h1, breadcrumb, bộ ảnh nhỏ; CLS 0", async ({
    browser,
  }) => {
    for (const [width, size] of [
      [1280, 72],
      [375, 48],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, {
        scope: "SITE",
        width,
        height: 812,
      });
      await page.goto(`/venues/${VENUE_SLUG}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const style = await page
        .locator('[data-season-slot="venue-hero-hat"]')
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el, "::before");
          return {
            width: Number.parseFloat(s.width),
            top: Number.parseFloat(s.top),
            image: s.backgroundImage,
          };
        });
      expect(style.width).toBe(size);
      expect(-style.top).toBeLessThanOrEqual(24);
      expect(style.image).toContain("santa-hat");
      const hat = await pseudoBox(page, '[data-season-slot="venue-hero-hat"]', "::before");
      for (const other of [
        "h1",
        'nav[aria-label*="Đường dẫn"], nav[aria-label*="breadcrumb" i]',
        'ul[aria-label="Bộ ảnh cụm sân"]',
      ]) {
        const box = await boxOf(page, other);
        if (hat && box) expect(overlaps(hat, box), `mũ giao ${other} ở ${width}px`).toBe(false);
      }
      await expectNoHorizontalScroll(page, `chi tiết ${width}px`);
      await expectNoNoelShift(page, `chi tiết cụm sân ${width}px`, async () => {
        await page.reload();
      });
      await context.close();
    }
  });

  test("TC-515: Tối giữ tuyết đọng góc ảnh, Sáng không có; không còn mũ cũ trong góc ảnh", async ({
    browser,
  }) => {
    for (const dark of [true, false]) {
      const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark });
      await page.goto(`/venues/${VENUE_SLUG}`);
      await expect(page.locator('[data-season-slot="venue-hero-cover"]')).toBeVisible();
      const after = await pseudo(
        page,
        '[data-season-slot="venue-hero-cover"]',
        "::after",
        "content",
      );
      expect(after !== "none" && after !== "normal", `tuyết góc ảnh, dark=${dark}`).toBe(dark);
      expect(
        await pseudo(page, '[data-season-slot="venue-hero-cover"]', "::before", "content"),
      ).toBe("none");
      await context.close();
    }
  });

  test("TC-516: ngoài mùa, Tắt, TOGGLE: không mũ, lưới thẻ không có khoảng trống thêm", async ({
    browser,
  }) => {
    const variants = [
      { mode: "OFF" as const, scope: "SITE" as const },
      { mode: "ON" as const, scope: "TOGGLE" as const },
      { mode: "AUTO" as const, scope: "SITE" as const, now: new Date("2027-03-15T12:00:00+07:00") },
    ];
    for (const variant of variants) {
      const { page, context } = await openSeasonPage(browser, variant);
      for (const path of ["/venues", `/venues/${VENUE_SLUG}`]) {
        await page.goto(path);
        await settle(page);
        if (path === "/venues") {
          const grid = await page
            .locator('[data-season-slot="venue-grid"]')
            .first()
            .evaluate((el) => getComputedStyle(el).paddingTop);
          expect(grid, JSON.stringify(variant)).toBe("0px");
          expect(await pseudo(page, '[data-season-slot="venue-card"]', "::before", "content")).toBe(
            "none",
          );
        } else {
          expect(
            await pseudo(page, '[data-season-slot="venue-hero-hat"]', "::before", "content"),
          ).toBe("none");
        }
      }
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-04 Bảng giá, tiến trình, thẻ Chi phí / Liên hệ", () => {
  // ui-polish-2 (Q6, TQ-8): TC-533 / TC-534 đổi CÓ CHỦ ĐÍCH. Nhãn "Cao điểm" hiện quanh năm (chữ thật
  // data-price-tier, không còn data-season-part=noel); ngoài mùa chỉ mất viền kẹo gậy + ruy băng. Hàng giá
  // đổi cấu trúc: nhãn nằm dòng dưới giờ nên tiêu chí "1 dòng" thành "giá không xuống dòng, hàng >= 44px".
  test("TC-533: bảng giá: viền kẹo gậy không che chữ, nhãn Cao điểm hiện quanh năm, ruy băng chỉ trong mùa; axe sạch", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, { scope: "SITE", dark });
      await page.goto(`/venues/${VENUE_SLUG}`);
      const frame = page.locator('[data-season-slot="price-table"]:visible').first();
      await expect(frame).toBeVisible();
      expect(
        await pseudo(page, '[data-season-slot="price-table"]', "::before", "pointer-events"),
      ).toBe("none");
      const peak = frame.locator('[data-price-tier="peak"]').first();
      await expect(peak).toBeVisible();
      await expect(peak).toHaveText("Cao điểm");
      expect(await peak.evaluate((el) => getComputedStyle(el).clipPath)).not.toBe("none");
      expect(await axeSerious(page)).toEqual([]);
      await context.close();
    }
    const off = await openSeasonPage(browser, { mode: "OFF" });
    await off.page.goto(`/venues/${VENUE_SLUG}`);
    // Ngoài mùa: nhãn vẫn hiện nhưng không có ruy băng, không có viền kẹo gậy
    const offPeak = off.page.locator('[data-price-tier="peak"]:visible').first();
    await expect(offPeak).toHaveText("Cao điểm");
    expect(await offPeak.evaluate((el) => getComputedStyle(el).clipPath)).toBe("none");
    expect(
      await pseudo(off.page, '[data-season-slot="price-table"]', "::before", "content"),
    ).toMatch(/^(none|normal)$/);
    await off.context.close();
  });

  test("TC-534: 375px: giá không xuống dòng, hàng >= 44px, không cuộn ngang", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE",
      width: 375,
      height: 812,
    });
    await page.goto(`/venues/${VENUE_SLUG}`);
    const row = page
      .locator('[data-season-slot="price-table"]:visible li')
      .filter({ has: page.locator('[data-price-tier="peak"]') })
      .first();
    await expect(row).toBeVisible();
    const metrics = await row.evaluate((li) => {
      const price = li.querySelector("[data-price-amount]") as HTMLElement;
      return {
        row: li.getBoundingClientRect().height,
        priceLines: Math.round(
          price.getBoundingClientRect().height /
            Number.parseFloat(getComputedStyle(price).lineHeight),
        ),
      };
    });
    expect(metrics.row).toBeGreaterThanOrEqual(44);
    expect(metrics.priceLines).toBe(1);
    await expectNoHorizontalScroll(page, "bảng giá 375px");
    await context.close();
  });

  test("TC-536 / TC-538: /booking/new: bóng tiến trình, minh họa Chi phí và Liên hệ", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", role: "customer" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await pickFirstFreeSlot(page, 2);
    const steps = page.locator('[data-season-slot="booking-steps"]');
    await expect(steps).toBeVisible();
    // Bước đang chọn: nhấp nháy rồi dừng ≤ 5 giây; bước xong sáng tĩnh; bước sau không quầng
    const current = steps.locator('[data-step-state="current"] [data-step-bulb]');
    const running = () =>
      current.evaluate(
        (el) =>
          el
            .getAnimations({ subtree: true })
            .filter(
              (a) =>
                (a as CSSAnimation).animationName === "season-bulb" && a.playState === "running",
            ).length,
      );
    expect(await running()).toBeGreaterThan(0);
    await page.waitForTimeout(5_500);
    expect(await running()).toBe(0);
    const todo = steps.locator('[data-step-state="todo"] [data-step-bulb]').first();
    if (await todo.count())
      expect(await todo.evaluate((el) => getComputedStyle(el, "::after").content)).toBe("none");

    // Minh họa thẻ Chi phí / Liên hệ không giao chữ; 375px hiện, 359px ẩn
    for (const [selector, label] of [
      ['[data-season-slot="cost"]', "Chi phí"],
      ['[data-season-slot="contact"]', "Liên hệ"],
    ] as const) {
      const art = await pseudoBox(page, selector, "::before");
      expect(art, label).not.toBeNull();
      for (const text of [`${selector} h2`, `${selector} li`]) {
        const box = await boxOf(page, text);
        if (art && box) expect(overlaps(art, box), `${label}: minh họa giao ${text}`).toBe(false);
      }
    }
    await page.setViewportSize({ width: 359, height: 812 });
    expect(await pseudo(page, '[data-season-slot="cost"]', "::before", "display")).toBe("none");
    expect(await pseudo(page, '[data-season-slot="contact"]', "::before", "display")).toBe("none");
    await page.setViewportSize({ width: 375, height: 812 });
    expect(await pseudo(page, '[data-season-slot="cost"]', "::before", "display")).not.toBe("none");
    await expectNoHorizontalScroll(page, "/booking/new 375px");
    await context.close();
  });

  test("TC-536: giảm chuyển động: bóng tiến trình sáng tĩnh", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE",
      role: "customer",
      reducedMotion: true,
    });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await pickFirstFreeSlot(page, 2);
    const name = await page
      .locator('[data-season-slot="booking-steps"] [data-step-state="current"] [data-step-bulb]')
      .evaluate((el) => getComputedStyle(el, "::after").animationName);
    expect(name).toBe("none");
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-06 Khung thiệp quanh mã QR check-in", () => {
  /** Chụp khung QR và giải mã bằng jsQR (đọc PNG bằng pngjs). */
  async function decodeFrame(page: Page): Promise<string | null> {
    // Chờ ảnh QR tải xong và hoạt ảnh mở hộp thoại kết thúc: chụp giữa chừng ra nền trong suốt / trống
    await page.waitForFunction(() => {
      const img = document.querySelector<HTMLImageElement>('[data-season-slot="qr-frame"] img');
      return !!img && img.complete && img.naturalWidth > 0;
    });
    // Chỉ chờ hoạt ảnh HỮU HẠN trong hộp thoại (dây đèn, tuyết... chạy vô hạn nên `finished` không bao giờ xong)
    await page.evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter((a) => {
              const target = (a.effect as KeyframeEffect | null)?.target;
              const iterations = a.effect?.getComputedTiming().iterations;
              return (
                target instanceof Element &&
                !!target.closest('[role="dialog"]') &&
                iterations !== Infinity
              );
            })
            .map((a) => a.finished.catch(() => undefined)),
        ),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]),
    );
    // Quét cả khung nhìn như máy quét thật (khung thiệp Noel, viền, góc trang trí đều nằm trong ảnh),
    // thử lại tối đa ~5 s. Không cắt theo boundingBox: toạ độ clip lệch khi trang phía sau đã cuộn (1280px).
    await page.locator('[data-season-slot="qr-frame"]').scrollIntoViewIfNeeded();
    let decoded: string | null = null;
    for (let attempt = 0; attempt < 10 && decoded === null; attempt++) {
      if (attempt > 0) await page.waitForTimeout(500);
      const png = PNG.sync.read(await page.screenshot({ scale: "css", animations: "disabled" }));
      decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data ?? null;
    }
    return decoded;
  }

  test("TC-552, TC-553: 8 tổ hợp (375 / 1280 x Sáng / Tối x SITE / SITE_FX): giải mã đúng; trang trí ngoài hộp trắng; hộp thoại không cuộn ngang", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const booking = await createCustomerBooking(E2E_WEB_URL, ACCOUNTS.customer.file, 5).catch(
      () => null,
    );
    test.skip(!booking, "không còn ô trống để tạo đơn cho test");
    try {
      for (const width of [375, 1280]) {
        for (const dark of [false, true]) {
          for (const scope of ["SITE", "SITE_FX"] as const) {
            const { page, context } = await openSeasonPage(browser, {
              scope,
              dark,
              width,
              height: 900,
              role: "customer",
            });
            await page.goto("/account/bookings");
            await page
              .getByRole("button", { name: `Mã check-in đơn ${booking!.code}` })
              .first()
              .click();
            const dialog = page.getByRole("dialog");
            await expect(dialog.getByTestId("check-in-code-text")).toBeVisible();
            await expect(dialog.getByRole("img", { name: /Mã QR check-in/ })).toBeVisible();
            const label = `${width}px ${dark ? "Tối" : "Sáng"} ${scope}`;
            const text = (await dialog.getByTestId("check-in-code-text").textContent()) ?? "";
            expect(await decodeFrame(page), label).toBe(text.trim());
            // Hộp trắng vẫn nền trắng ở Tối
            const white = await dialog
              .getByRole("img", { name: /Mã QR check-in/ })
              .evaluate((el) => getComputedStyle(el.parentElement as Element).backgroundColor);
            expect(white, label).toBe("rgb(255, 255, 255)");
            // Trang trí ngoài hộp trắng; hộp thoại không cuộn ngang
            const whiteBox = await dialog
              .getByRole("img", { name: /Mã QR check-in/ })
              .evaluate((el) => {
                const r = (el.parentElement as Element).getBoundingClientRect();
                return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
              });
            const band = await dialog.locator('[data-season-slot="qr-frame"]').evaluate((el) => {
              const s = getComputedStyle(el, "::before");
              return { inset: s.top, padding: s.paddingTop };
            });
            expect(band.inset, label).toBe("-8px");
            expect(whiteBox.right - whiteBox.left, label).toBeGreaterThanOrEqual(272 - 1);
            expect(
              await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
              `${label}: hộp thoại không cuộn ngang`,
            ).toBe(true);
            await page.keyboard.press("Escape");
            await context.close();
          }
        }
      }
    } finally {
      await booking?.cleanup();
    }
  });

  test("TC-554: ngoài mùa / TOGGLE: hộp thoại Mã check-in không có khung; /staff/scan không có khung", async ({
    browser,
  }) => {
    const booking = await createCustomerBooking(E2E_WEB_URL, ACCOUNTS.customer.file, 5).catch(
      () => null,
    );
    test.skip(!booking, "không còn ô trống để tạo đơn cho test");
    try {
      for (const variant of [{ mode: "OFF" as const }, { scope: "TOGGLE" as const }]) {
        const { page, context } = await openSeasonPage(browser, { ...variant, role: "customer" });
        await page.goto("/account/bookings");
        await page
          .getByRole("button", { name: `Mã check-in đơn ${booking!.code}` })
          .first()
          .click();
        await expect(page.getByTestId("check-in-code-text")).toBeVisible();
        expect(await pseudo(page, '[data-season-slot="qr-frame"]', "::before", "content")).toBe(
          "none",
        );
        expect(await pseudo(page, '[data-season-slot="qr-frame"]', "::after", "content")).toBe(
          "none",
        );
        await context.close();
      }
      const scan = await openSeasonPage(browser, { scope: "SITE", role: "staff" });
      await scan.page.goto("/staff/scan");
      await expect(scan.page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(scan.page.locator('[data-season-slot="qr-frame"]')).toHaveCount(0);
      await scan.context.close();
    } finally {
      await booking?.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("Quy tắc chung (đợt 1)", () => {
  const PUBLIC_PAGES = ["/", "/venues", `/venues/${VENUE_SLUG}`] as const;

  test("TC-569, TC-570: ngoài mùa / Tắt / TOGGLE: 0 request /themes/, không phần tử trang trí hiện, kích thước Hero như nhau", async ({
    browser,
  }) => {
    const variants = [
      { name: "ngoài mùa", mode: "AUTO" as const, now: new Date("2027-03-15T12:00:00+07:00") },
      { name: "Tắt", mode: "OFF" as const },
      { name: "TOGGLE", mode: "ON" as const, scope: "TOGGLE" as const },
    ];
    const heroHeights: number[] = [];
    for (const variant of variants) {
      const { page, context, requests } = await openSeasonPage(browser, variant);
      for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        await settle(page);
        if (path === "/") {
          const hero = await boxOf(page, '[data-season-slot="hero"]');
          heroHeights.push(Math.round(hero!.bottom - hero!.top));
        }
        const attrs = await html(page).evaluate((el) => ({
          scope: el.getAttribute("data-season-scope"),
          warm: el.hasAttribute("data-season-warm"),
        }));
        expect(["site", "site_fx"], `${variant.name} ${path}`).not.toContain(attrs.scope);
        expect(attrs.warm).toBe(false);
        const visible = await page.evaluate(
          () =>
            [...document.querySelectorAll('[data-season-deco], [data-season-part="noel"]')].filter(
              // Phần tử con của cha display:none có display riêng khác none: dùng getClientRects
              (el) => el.getClientRects().length > 0,
            ).length,
        );
        expect(visible, `${variant.name} ${path}: phần tử trang trí hiện`).toBe(0);
      }
      expect(
        requests.filter((p) => p.startsWith("/themes/") || /season-confetti/.test(p)),
        variant.name,
      ).toEqual([]);
      await context.close();
    }
    expect(new Set(heroHeights).size, "chiều cao Hero bằng nhau giữa các biến thể").toBe(1);
  });

  test("TC-571, TC-574: 375px, SITE và SITE_FX x Sáng / Tối: không cuộn ngang, một h1, CLS 0 ở /, chi tiết; axe sạch", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const pages = ["/", "/venues", `/venues/${VENUE_SLUG}`];
    for (const scope of ["SITE", "SITE_FX"] as const) {
      for (const dark of [false, true]) {
        const { page, context } = await openSeasonPage(browser, {
          scope,
          dark,
          width: 375,
          height: 812,
        });
        for (const path of pages) {
          const label = `${path} ${scope} ${dark ? "Tối" : "Sáng"}`;
          await page.goto(path);
          await settle(page);
          expect(await page.evaluate(noScrollX), `${label}: không cuộn ngang`).toBe(true);
          await expect(page.getByRole("heading", { level: 1 }), label).toHaveCount(1);
          if (path !== "/venues") {
            await expectNoNoelShift(page, `${label}: CLS`, async () => {
              await page.reload();
            });
          }
          expect(await axeSerious(page), `${label}: axe`).toEqual([]);
        }
        await context.close();
      }
    }
  });

  test("TC-576: mức TOGGLE: không phần nào của Noel nâng cao; nút gạt vẫn đổi Sáng / Tối", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, { scope: "TOGGLE" });
    await page.goto("/");
    await expect(page.locator('[data-season-deco="hero-scene"]')).toBeHidden();
    expect(await pseudo(page, '[data-season-slot="venue-card"]', "::before", "content")).toBe(
      "none",
    );
    expect(requests.filter((p) => p.startsWith("/themes/"))).toEqual([]);
    await themeToggle(page).click();
    await expect(html(page)).toHaveClass(/dark/);
    await context.close();
  });

  test("TC-577: biên mùa theo giờ VN: còn trang trí 23:59 06/01, hết lúc 00:00 07/01, dù trình duyệt ở múi giờ khác", async ({
    browser,
  }) => {
    for (const [now, expected] of [
      [new Date("2027-01-06T23:59:00+07:00"), true],
      [new Date("2027-01-07T00:00:00+07:00"), false],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, {
        mode: "AUTO",
        scope: "SITE",
        now,
        timezoneId: "America/New_York",
      });
      await page.goto("/venues");
      await settle(page);
      const active = await html(page).evaluate((el) => el.getAttribute("data-season") === "noel");
      expect(active, now.toISOString()).toBe(expected);
      await context.close();
    }
  });
});

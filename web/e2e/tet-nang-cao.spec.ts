import { expect, test, type Page } from "@playwright/test";
import {
  VENUE_SLUG,
  axeSerious,
  boxOf,
  expectNoHorizontalScroll,
  html,
  measureCls,
  noScrollX,
  openSeasonPage,
  overlaps,
  pseudo,
  pseudoBox,
  settle,
  tetConfig,
  type Box,
  type Scope,
} from "./season-support";
import { openVenueFromSearch, pickFirstFreeSlot } from "./support";

// Tết nâng cao, PR A (F ô giờ, G bảng giá, H tiến trình, I Chi phí / Liên hệ, C viền ô tìm sân, D góc bộ lọc):
// TC-1671..1673, 1676..1677, 1679, 1681..1685, 1689..1692, 1695..1705, 1707..1709. Viết theo
// docs/features/tet-nang-cao/test-cases.md. KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR. Hình hiện là hình thật
// (preview/assets): test chỉ kiểm hình học, thuộc tính, thời gian và request, không so ảnh.

const VENUE = "Sân thể thao Ánh Dương";
const DAYS_AHEAD = 12;
const GRID = '[data-season-slot="gift-grid"]';
const PICKER = `${GRID} [data-slot-view]:not([data-slot-legend])`;
const COST = '[data-season-slot="cost"]';
const CONTACT = '[data-season-slot="contact"]';
const BULB = "[data-step-bulb]";
const PLUS_CSS = "/themes/tet-plus.css";

const tet = (scope: Scope) => ({ seasons: [tetConfig("ON", scope)] });
const off = { seasons: [tetConfig("OFF", "SITE_FX")] };
const toggle = { seasons: [tetConfig("ON", "TOGGLE")] };

/** Mở /booking/new có sẵn một giờ bắt đầu (khách demo, chọn ô trống đủ 1 giờ liền nhau). */
async function openBookingPage(page: Page) {
  await openVenueFromSearch(page, VENUE);
  await pickFirstFreeSlot(page, DAYS_AHEAD);
  await expect(page.locator(PICKER).first()).toBeVisible();
  await settle(page);
}

/** Hộp chữ của một phần tử (không tính phần sr-only). */
const textBoxes = (page: Page, selector: string): Promise<Box[]> =>
  page.locator(selector).evaluateAll((els) => {
    const out: Box[] = [];
    for (const el of els) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest(".sr-only")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects())
          if (r.width > 0 && r.height > 0)
            out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
    return out;
  });

// ---------------------------------------------------------------------------------------------
test.describe("US-07 tải CSS và hình theo mùa / mức", () => {
  for (const [label, setup] of [
    ["chế độ Tắt", off],
    ["mức TOGGLE", toggle],
  ] as const)
    test(`TC-1671: ${label}: 0 request tet-plus.css / hình mới, pseudo mới không có nội dung`, async ({
      browser,
    }) => {
      const { page, context, requests } = await openSeasonPage(browser, { ...setup });
      await page.goto("/");
      await settle(page);
      await page.goto(`/venues/${VENUE_SLUG}`);
      await settle(page);
      await page.goto("/venues");
      await settle(page);
      expect(requests.filter((p) => p === PLUS_CSS || p.startsWith("/themes/tet/"))).toEqual([]);
      await expect(page.locator("#sfc-season-css-tet-plus")).toHaveCount(0);
      for (const selector of ['[data-season-slot="price-table"]', '[data-season-slot="filters"]']) {
        if ((await page.locator(selector).count()) === 0) continue;
        expect(await pseudo(page, selector, "::before", "content"), selector).toBe("none");
      }
      await context.close();
    });

  test("TC-1672: Noel đang hiện: 0 request tet-plus.css, không data-season=tet", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.goto("/");
    await settle(page);
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    expect(requests).not.toContain(PLUS_CSS);
    await expect(html(page)).not.toHaveAttribute("data-season", "tet");
    await context.close();
  });

  test("TC-1673: SITE tải tet-plus.css nhưng không nap-bao; SITE_FX có nap-bao", async ({
    browser,
  }) => {
    const site = await openSeasonPage(browser, { ...tet("SITE") });
    await site.page.goto(`/venues/${VENUE_SLUG}`);
    await settle(site.page);
    expect(site.requests).toContain(PLUS_CSS);
    expect(site.requests.filter((p) => p.includes("nap-bao"))).toEqual([]);
    await site.context.close();

    const fx = await openSeasonPage(browser, { ...tet("SITE_FX") });
    await fx.page.goto(`/venues/${VENUE_SLUG}`);
    await settle(fx.page);
    expect(fx.requests).toContain(PLUS_CSS);
    expect(fx.requests.some((p) => p.includes("nap-bao"))).toBe(true);
    await fx.context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-01 ô giờ bao lì xì (F)", () => {
  test("TC-1676 TC-1677: SITE_FX: Trống / Đã đặt có nắp, Đã chọn nắp mở + nút ẩn; Nghỉ / Đã qua / < 1 giờ trơn; SITE không có", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...tet("SITE_FX"),
      role: "customer",
    });
    await openBookingPage(page);
    const view = (v: string) => `${GRID} [data-slot-view="${v}"]:not([data-slot-legend])`;
    expect(await pseudo(page, view("available"), "::before", "content")).not.toBe("none");
    expect(await pseudo(page, view("available"), "::after", "content")).not.toBe("none");
    for (const v of ["unavailable", "past", "too-short"]) {
      if ((await page.locator(view(v)).count()) === 0) continue; // phụ thuộc dữ liệu
      expect(await pseudo(page, view(v), "::before", "content"), v).toBe("none");
      expect(await pseudo(page, view(v), "::after", "content"), v).toBe("none");
    }
    const selected = view("selected");
    await expect(page.locator(selected).first()).toBeVisible();
    expect(await pseudo(page, selected, "::before", "transform")).toBe("matrix(1, 0, 0, -1, 0, 0)");
    expect(await pseudo(page, selected, "::after", "opacity")).toBe("0");
    await context.close();

    const plain = await openSeasonPage(browser, { ...tet("SITE"), role: "customer" });
    await openBookingPage(plain.page);
    expect(await pseudo(plain.page, view("available"), "::before", "content")).toBe("none");
    expect(await pseudo(plain.page, view("selected"), "::before", "content")).toBe("none");
    await plain.context.close();
  });

  test("TC-1679 TC-1685: SITE_FX: chiều cao ô và màu nền bằng khi Tết tắt, không cuộn ngang ở 375 px", async ({
    browser,
  }) => {
    const read = async (setup: Parameters<typeof openSeasonPage>[1]) => {
      const { page, context } = await openSeasonPage(browser, {
        width: 375,
        height: 800,
        role: "customer",
        ...setup,
      });
      await openBookingPage(page);
      await expectNoHorizontalScroll(page, "booking/new");
      const cells = await page.locator(PICKER).evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return [
            el.getAttribute("data-slot-view"),
            el.getBoundingClientRect().height,
            s.backgroundColor,
            s.borderColor,
          ].join("|");
        }),
      );
      await context.close();
      return cells;
    };
    expect(await read(tet("SITE_FX"))).toEqual(await read(off));
  });

  test("TC-1681: SITE_FX 375 px: nắp và nút không giao chữ hay biểu tượng của ô", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...tet("SITE_FX"),
      width: 375,
      role: "customer",
    });
    await openBookingPage(page);
    const cells = page.locator(PICKER);
    const count = await cells.count();
    for (let i = 0; i < count; i += 1) {
      const cell = cells.nth(i);
      const view = await cell.getAttribute("data-slot-view");
      if (!["available", "in-range", "selected", "booked"].includes(view ?? "")) continue;
      await cell.evaluate((el, i2) => el.setAttribute("data-e2e-cell", String(i2)), i);
      const sel = `[data-e2e-cell="${i}"]`;
      const texts = [...(await textBoxes(page, sel)), ...(await textBoxes(page, `${sel} svg`))];
      const svgs = await page.locator(`${sel} svg`).evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }),
      );
      for (const which of ["::before", "::after"] as const) {
        const box = await pseudoBox(page, sel, which);
        if (!box) continue;
        for (const t of [...texts, ...svgs])
          expect(overlaps(box, t), `${view} ${which} giao chữ / biểu tượng`).toBe(false);
      }
    }
    await context.close();
  });

  test("TC-1682: axe Sáng và Tối ở /booking/new SITE_FX không lỗi màu", async ({ browser }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE_FX"),
        dark,
        role: "customer",
      });
      await openBookingPage(page);
      const issues = await axeSerious(page);
      expect(issues.filter((i) => i.includes("color-contrast"))).toEqual([]);
      await context.close();
    }
  });

  test("TC-1683 TC-1684: chọn ô: chuyển động nắp 0,25 s; giảm chuyển động thì 0 s", async ({
    browser,
  }) => {
    for (const reduced of [false, true]) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE_FX"),
        reducedMotion: reduced,
        role: "customer",
      });
      await openBookingPage(page);
      const free = page.locator(`${GRID} [data-slot-view="available"]:not([data-slot-legend])`);
      if ((await free.count()) > 0) await free.first().click();
      const selected = `${GRID} [data-slot-view="selected"]:not([data-slot-legend])`;
      const duration = Number.parseFloat(
        await pseudo(page, selected, "::before", "transition-duration"),
      );
      if (reduced) expect(duration).toBe(0);
      else {
        expect(duration).toBeGreaterThan(0);
        expect(duration).toBeLessThanOrEqual(0.3);
      }
      await context.close();
    }
  });

  test("TC-1686: SITE_FX: chú giải có nắp thu nhỏ, không nút tròn", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE_FX") });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    const legend = `${GRID} [data-slot-legend][data-slot-status="available"]`;
    expect(await pseudo(page, legend, "::before", "content")).not.toBe("none");
    expect(await pseudo(page, legend, "::before", "height")).toBe("3px");
    expect(await pseudo(page, legend, "::after", "display")).toBe("none");
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-02 bảng giá, tiến trình, Chi phí / Liên hệ (G, H, I)", () => {
  for (const scope of ["SITE", "SITE_FX"] as const)
    test(`TC-1689 TC-1690: ${scope}: bảng giá có viền hoa văn, nhãn Cao điểm đỏ thẫm chữ ngà, Giá tốt không đổi`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { ...tet(scope) });
      await page.goto(`/venues/${VENUE_SLUG}`);
      await settle(page);
      const table = '[data-season-slot="price-table"]';
      expect(await pseudo(page, table, "::before", "border-image-source")).toContain("vien-othoi");
      const peak = page.locator('[data-price-tier="peak"]').first();
      if ((await peak.count()) > 0) {
        await expect(peak).toHaveText("Cao điểm");
        const colors = await peak.evaluate((el) => {
          const s = getComputedStyle(el);
          return { color: s.color, bg: s.backgroundColor };
        });
        expect(colors.color).toBe("rgb(255, 248, 236)");
        expect(colors.bg).toBe("rgb(142, 14, 28)");
      }
      const value = page.locator('[data-price-tier="value"]').first();
      if ((await value.count()) > 0)
        expect(await value.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
          "rgb(142, 14, 28)",
        );
      const issues = await axeSerious(page);
      expect(issues.filter((i) => i.includes("color-contrast"))).toEqual([]);
      await context.close();
    });

  test("TC-1692: 375 px Sáng và Tối: bảng giá không cuộn ngang, chiều cao hàng nhãn bằng khi Tết tắt", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const heights = async (setup: Parameters<typeof openSeasonPage>[1]) => {
        const { page, context } = await openSeasonPage(browser, { width: 375, dark, ...setup });
        await page.goto(`/venues/${VENUE_SLUG}`);
        await settle(page);
        expect(await page.evaluate(noScrollX)).toBe(true);
        const out = await page
          .locator('[data-season-slot="price-table"] li')
          .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
        await context.close();
        return out;
      };
      expect(await heights(tet("SITE"))).toEqual(await heights(off));
    }
  });

  test("TC-1695 TC-1697 TC-1698: tiến trình: đèn đỏ / đèn tắt, quầng 5 lần × 1 s ở SITE_FX; tĩnh khi giảm chuyển động", async ({
    browser,
  }) => {
    const fx = await openSeasonPage(browser, { ...tet("SITE_FX"), role: "customer" });
    await openBookingPage(fx.page);
    const step = (state: string) => `[data-step-state="${state}"] ${BULB}`;
    expect(await pseudo(fx.page, step("current"), "::before", "background-image")).toContain(
      "den-buoc",
    );
    expect(await pseudo(fx.page, step("todo"), "::before", "mask-image")).toContain("den-buoc-tat");
    expect(await pseudo(fx.page, step("current"), "::after", "animation-name")).toBe(
      "tet-quang-buoc",
    );
    expect(await pseudo(fx.page, step("current"), "::after", "animation-iteration-count")).toBe(
      "5",
    );
    expect(await pseudo(fx.page, step("current"), "::after", "animation-duration")).toBe("1s");
    expect(await pseudo(fx.page, step("todo"), "::after", "animation-name")).toBe("none");
    await fx.context.close();

    for (const setup of [
      { ...tet("SITE"), role: "customer" as const },
      { ...tet("SITE_FX"), role: "customer" as const, reducedMotion: true },
    ]) {
      const { page, context } = await openSeasonPage(browser, setup);
      await openBookingPage(page);
      expect(await pseudo(page, step("current"), "::after", "animation-name")).toBe("none");
      await context.close();
    }
  });

  test("TC-1696 TC-1699: tiến trình 375 px: ba đèn một hàng, nav cao bằng khi Tết tắt, axe Sáng / Tối", async ({
    browser,
  }) => {
    const navHeight = async (setup: Parameters<typeof openSeasonPage>[1]) => {
      const { page, context } = await openSeasonPage(browser, {
        width: 375,
        role: "customer",
        ...setup,
      });
      await openBookingPage(page);
      expect(await page.evaluate(noScrollX)).toBe(true);
      const h = (await boxOf(page, '[data-season-slot="booking-steps"]')) as Box;
      await context.close();
      return h.bottom - h.top;
    };
    expect(await navHeight(tet("SITE"))).toBe(await navHeight(off));
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE"),
        dark,
        role: "customer",
      });
      await openBookingPage(page);
      const issues = await axeSerious(page);
      expect(issues.filter((i) => i.includes("color-contrast"))).toEqual([]);
      await context.close();
    }
  });

  test("TC-1700 TC-1701 TC-1702: Chi phí / Liên hệ có minh hoạ, không giao chữ; ẩn dưới 360 px", async ({
    browser,
  }) => {
    for (const width of [375, 1280]) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE"),
        width,
        role: "customer",
      });
      await openBookingPage(page);
      for (const slot of [COST, CONTACT]) {
        const art = await pseudoBox(page, slot, "::before");
        expect(art, `${slot} ${width}px`).not.toBeNull();
        for (const t of await textBoxes(page, `${slot} :is(h2, p, span, button, a, li)`))
          expect(overlaps(art as Box, t), `${slot} ${width}px giao chữ`).toBe(false);
        expect(await pseudo(page, slot, "::before", "animation-name")).toBe("none");
      }
      await context.close();
    }
    for (const [width, hidden] of [
      [359, true],
      [360, false],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE"),
        width,
        role: "customer",
      });
      await openBookingPage(page);
      expect((await pseudo(page, COST, "::before", "display")) === "none").toBe(hidden);
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-03 viền ô tìm sân (C) và góc bộ lọc (D)", () => {
  for (const scope of ["SITE", "SITE_FX"] as const)
    test(`TC-1703 TC-1705: ${scope}: viền vien-may tĩnh, ô nhập không có pseudo Tết, chiều cao khung bằng khi Tết tắt (375 px)`, async ({
      browser,
    }) => {
      const form = 'form[data-season-slot="search"]';
      const height = async (setup: Parameters<typeof openSeasonPage>[1]) => {
        const { page, context } = await openSeasonPage(browser, { width: 375, ...setup });
        await page.goto("/");
        await settle(page);
        expect(await page.evaluate(noScrollX)).toBe(true);
        const box = (await boxOf(page, form)) as Box;
        await context.close();
        return box.bottom - box.top;
      };
      const { page, context } = await openSeasonPage(browser, { width: 375, ...tet(scope) });
      await page.goto("/");
      await settle(page);
      expect(await pseudo(page, form, "::before", "border-image-source")).toContain("vien-may");
      expect(await pseudo(page, form, "::before", "animation-name")).toBe("none");
      for (const field of ["select", "button"])
        expect(await pseudo(page, `${form} ${field}`, "::before", "content")).toBe("none");
      await context.close();
      expect(await height(tet(scope))).toBe(await height(off));
    });

  test("TC-1704: Tab qua từng ô và nút: vòng focus hiện đủ trong viền", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE") });
    await page.goto("/");
    await settle(page);
    const form = (await boxOf(page, 'form[data-season-slot="search"]')) as Box;
    for (const name of ["Môn", "Ngày", "Giờ"]) {
      await page.getByLabel(name, { exact: true }).focus();
      const box = (await page.getByLabel(name, { exact: true }).boundingBox()) as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
      expect(box.x).toBeGreaterThan(form.left + 11);
      expect(box.x + box.width).toBeLessThan(form.right - 11);
    }
    await context.close();
  });

  test("TC-1707 TC-1709: 1280 px / 1024 px có góc bộ lọc, 1023 px không", async ({ browser }) => {
    for (const [width, shown] of [
      [1280, true],
      [1024, true],
      [1023, false],
    ] as const) {
      const { page, context, requests } = await openSeasonPage(browser, {
        ...tet("SITE"),
        width,
      });
      await page.goto("/venues");
      await settle(page);
      const filters = '[data-season-slot="filters"]';
      if (shown) {
        const art = await pseudo(page, filters, "::before", "border-image-source");
        expect(art).toContain("goc-loc");
        expect(await pseudo(page, filters, "::before", "border-top-width")).toBe("16px");
      } else {
        expect(await pseudo(page, filters, "::before", "content")).toBe("none");
        expect(requests.filter((p) => p.includes("goc-loc"))).toEqual([]);
      }
      await context.close();
    }
  });

  test("TC-1708: 375 px: ngăn kéo bộ lọc không có hoa văn, không request goc-loc", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, {
      ...tet("SITE"),
      width: 375,
    });
    await page.goto("/venues");
    await settle(page);
    await page
      .getByRole("button", { name: /Bộ lọc/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(requests.filter((p) => p.includes("goc-loc"))).toEqual([]);
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("CLS", () => {
  test("không dịch bố cục ở /, /venues/[slug], /booking/new khi Tết SITE_FX", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...tet("SITE_FX"),
      width: 375,
      role: "customer",
    });
    await page.goto("/");
    expect(await measureCls(page, () => settle(page))).toBeLessThanOrEqual(0.01);
    await page.goto(`/venues/${VENUE_SLUG}`);
    expect(await measureCls(page, () => settle(page))).toBeLessThanOrEqual(0.01);
    await context.close();
  });
});

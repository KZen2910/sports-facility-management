import { expect, test, type Page } from "@playwright/test";
import { coupletPairForSlug } from "../src/lib/tet-couplets";
import { openVenueFromSearch, pickFirstFreeSlot } from "./support";
import {
  html,
  blockGsapChunks,
  boxOf,
  overlaps,
  watchGsap,
  noScrollX,
  openSeasonPage,
  settle,
  tetConfig,
  vnTime,
  VENUE_SLUG,
} from "./season-support";

// Giao diện Tết PR2, hình tĩnh + nhánh "không hiệu ứng" (tet-theme FE-27): TC-1564, 1584, 1625, 1631, 1638, 1641.
// Viết theo docs/features/tet-theme/test-cases.md. KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR.
// Mặc định page.clock = 05/02/2027 12:00 giờ VN (trong mùa Tết, năm có con giáp Dê); reducedMotion khi đo hình học.

const IN_SEASON = vnTime("2027-02-05T12:00:00");
const setup = (scope: "SITE" | "SITE_FX", extra: Record<string, unknown> = {}) => ({
  now: IN_SEASON,
  seasons: [tetConfig("ON", scope)],
  reducedMotion: true,
  ...extra,
});
const themeFiles = (requests: string[]) => requests.filter((p) => p.startsWith("/themes/tet/"));

test.describe("TC-1625 cảnh Hero theo khổ màn hình", () => {
  for (const dark of [false, true]) {
    for (const width of [375, 767, 768, 1023, 1024, 1440, 1920]) {
      test(`${dark ? "Tối" : "Sáng"} ${width}px`, async ({ browser }) => {
        const { page, context, requests } = await openSeasonPage(
          browser,
          setup("SITE_FX", { dark, width, height: 900 }),
        );
        await page.goto("/");
        await settle(page);
        await page.locator("[data-season-inline='hero'][data-ready]").waitFor();
        const mode = dark ? "toi" : "sang";
        const other = dark ? "sang" : "toi";
        const files = themeFiles(requests).join(" ");
        const scene = width < 600 ? "hep" : "rong";
        expect(files).toContain(`hero-${mode}-${scene}`);
        expect(files).not.toContain(`hero-${other}-`); // không tải trước cảnh chế độ còn lại
        // < 768: Dê chắp tay; không lân dưới 1024; lân chỉ ở Tối khổ rộng
        expect(files.includes("lan-mua")).toBe(dark && width >= 1024);
        // Cảnh chạy hết bề rộng (không bị cắt cứng ở hộp 1440): phần tử cảnh cuối cùng chạm mép phải
        if (width >= 1441) {
          const box = await page.locator("svg.tet-scene-r").boundingBox();
          expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(width);
        }
        expect(await page.evaluate(noScrollX)).toBe(true);
        await context.close();
      });
    }
  }
});

test("TC-1564 h1, mô tả, form và pill không bị hình đè; Hero cao ≥ 520 (≥ 768)", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(
    browser,
    setup("SITE", { width: 1280, height: 900 }),
  );
  await page.goto("/");
  await settle(page);
  await page.locator("[data-season-inline='hero'][data-ready]").waitFor();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tối nay chơi ở đâu?");
  const hero = await page.locator("[data-season-slot='hero']").boundingBox();
  expect(hero?.height ?? 0).toBeGreaterThanOrEqual(520);
  const scene = page.locator("[data-season-inline='hero'][data-ready] svg").first();
  await expect(scene).toHaveCount(1);
  await expect(scene).toHaveAttribute("aria-hidden", "true");
  // Hộp h1, mô tả, form tìm kiếm không giao hộp bất kỳ hình trang trí (.tet-npc: Dê, lân)
  const npcs = await page.locator(".tet-npc").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }),
  );
  for (const selector of ["h1#hero-title", "[data-hero-text] p", "form"]) {
    const box = await boxOf(page, selector);
    expect(box, selector).not.toBeNull();
    for (const npc of npcs) expect(overlaps(box!, npc), selector).toBe(false);
  }
  await context.close();
});

test("TC-1631 / 1641 SITE và SITE_FX + giảm chuyển động: không GSAP, không canvas, câu đối hiện đủ", async ({
  browser,
}) => {
  for (const scope of ["SITE", "SITE_FX"] as const) {
    const { page, context } = await openSeasonPage(
      browser,
      setup(scope, { dark: true, width: 1440, height: 900 }),
    );
    const gsap = watchGsap(page);
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    expect(await gsap.loaded()).toBe(false);
    await expect(page.locator("canvas[data-tet-fw]")).toHaveCount(0);
    await expect(page.locator("[data-write]")).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity)
            .length,
      ),
    ).toBe(0);
    expect(await html(page).getAttribute("data-tet-fx")).toBeNull();
    await context.close();
  }
});

const LIXI_VENUE = "Nhà thi đấu Bình Minh";

/** Tới màn thành công với POST /api/bookings được mô phỏng (không ghi DB); `conflict` trả 409. */
async function bookWithMock(page: Page, conflict = false) {
  await page.route("**/api/bookings", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    if (conflict) {
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "BOOKING_CONFLICT", message: "Khung giờ này đã có người đặt" },
        }),
      });
    }
    const body = route.request().postDataJSON() as {
      courtId: number;
      startAt: string;
      endAt: string;
      expectedPrice: string;
    };
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          id: 987654,
          courtId: body.courtId,
          startAt: body.startAt,
          endAt: body.endAt,
          totalPrice: body.expectedPrice,
          status: "CONFIRMED",
          court: { id: body.courtId, name: "Sân 1", sport: { id: 1, name: "Pickleball" } },
          venue: { id: 1, slug: VENUE_SLUG, name: LIXI_VENUE, address: "1 Đường Mẫu" },
        },
      }),
    });
  });
  await openVenueFromSearch(page, LIXI_VENUE);
  await pickFirstFreeSlot(page, 9);
  await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
}

const fxSetup = (extra: Record<string, unknown> = {}) =>
  setup("SITE_FX", {
    role: "customer",
    now: undefined, // dùng giờ thật: lưới giờ trống và hạn đặt tính theo ngày của máy chủ
    reducedMotion: false,
    width: 1280,
    height: 900,
    ...extra,
  });

test("TC-1580 / 1651 SITE_FX: thiệp đọc được ngay, có nút Mở lì xì, pháo hoa canvas có vẽ, tự mở sau 7 s", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await bookWithMock(page);
  await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
  // Thông tin đơn có trong DOM ngay, chỉ một bản
  await expect(page.locator("[data-tet-lixi] dl")).toHaveCount(1);
  await expect(page.locator("[data-tet-lixi] dl")).toBeVisible();
  const open = page.getByRole("button", { name: "Mở lì xì" });
  await expect(open).toBeVisible();
  const canvas = page.locator("canvas[data-tet-fw='success']");
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  // B-9: khối thành công nền đỏ Tết, canvas pháo hoa phủ cả khối (không chỉ vài chấm trong khung nhỏ)
  const area = page.locator("[data-season-slot='success-card']");
  expect(await area.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
    "radial-gradient",
  );
  const [areaBox, canvasBox] = [await area.boundingBox(), await canvas.boundingBox()];
  expect(canvasBox?.width ?? 0).toBeGreaterThanOrEqual((areaBox?.width ?? 1) - 4);
  expect(canvasBox?.height ?? 0).toBeGreaterThanOrEqual((areaBox?.height ?? 1) - 4);
  // B-8: bao lì xì thật (thân + nắp) hiện ra, thiệp nằm trong DOM đúng một bản
  await expect(page.locator("[data-season-deco='tet-lixi-bag']")).toBeVisible();
  await expect(page.locator("[data-season-deco='tet-lixi-lid']")).toBeVisible();
  await expect(page.locator("[data-tet-lixi] [role='status']")).toHaveCount(1);
  await expect
    .poll(
      () =>
        canvas.evaluate((el) => {
          const c = el as HTMLCanvasElement;
          const ctx = c.getContext("2d");
          if (!ctx || c.width === 0) return false;
          const data = ctx.getImageData(0, 0, c.width, c.height).data;
          for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
          return false;
        }),
      { timeout: 4_000, message: "pháo hoa phải vẽ ít nhất một điểm ảnh" },
    )
    .toBe(true);
  // TC-1652(a): không bấm thì tự mở sau 7 s (chủ dự án đổi từ 3 s, 2026-12-22; + dung sai); nút thành "Đã mở lì xì", aria-disabled
  const opened = page.getByRole("button", { name: "Đã mở lì xì" });
  await expect(opened).toBeVisible({ timeout: 12_000 });
  await expect(opened).toHaveAttribute("aria-disabled", "true");
  await expect(opened).not.toHaveAttribute("disabled", /.*/);
  // Khoá một lần mỗi đơn chỉ ghi khi thật sự chạy (TC-1582)
  const keys = await page.evaluate(() =>
    Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-tet-lixi:")),
  );
  expect(keys.length).toBe(1);
  await context.close();
});

test("TC-1584 (a)(b) SITE và SITE_FX + giảm chuyển động: lì xì mở sẵn, thiệp đủ thông tin, không canvas, không khoá", async ({
  browser,
}) => {
  const cases = [
    { scope: "SITE", reducedMotion: false },
    { scope: "SITE_FX", reducedMotion: true },
  ] as const;
  for (const c of cases) {
    const { page, context } = await openSeasonPage(
      browser,
      setup(c.scope, {
        role: "customer",
        now: undefined,
        reducedMotion: c.reducedMotion,
        width: 1280,
      }),
    );
    const gsap = watchGsap(page);
    await bookWithMock(page);
    await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    await expect(page.locator("[data-tet-lixi] dl")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở lì xì" })).toHaveCount(0);
    await expect(page.locator("canvas[data-tet-fw]")).toHaveCount(0);
    // B-8: thiệp mở sẵn nhưng vẫn có bao lì xì phía sau (trạng thái cuối do CSS vẽ)
    await expect(page.locator("[data-season-deco='tet-lixi-bag']")).toBeVisible();
    expect(await gsap.loaded()).toBe(false);
    expect(
      await page.evaluate(() =>
        Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-tet-lixi:")),
      ),
    ).toEqual([]);
    await context.close();
  }
});

test("TC-1584 (c) SITE_FX nhưng chặn chunk GSAP: thiệp vẫn đủ thông tin, không nút chờ, không lỗi", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await blockGsapChunks(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await bookWithMock(page);
  await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
  await expect(page.locator("[data-tet-lixi] dl")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở lì xì" })).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test("TC-1584 (d) đặt trùng giờ (409): không lì xì, không pháo hoa, báo lỗi tiếng Việt", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await bookWithMock(page, true);
  // Lỗi hiện ở hai nơi: khoanh vùng theo khối "Tóm tắt đơn" (strict mode không cho getByText khớp 2 phần tử)
  await expect(
    page
      .getByRole("complementary", { name: "Tóm tắt đơn" })
      .getByText("Khung giờ này đã có người đặt, vui lòng chọn giờ khác"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở lì xì" })).toHaveCount(0);
  await expect(page.locator("[data-tet-lixi]")).toHaveCount(0);
  await expect(page.locator("canvas[data-tet-fw]")).toHaveCount(0);
  await context.close();
});

test("TC-1638 SITE: không request chunk GSAP / pháo hoa ở mọi trang công khai", async ({
  browser,
}) => {
  const { page, context, requests } = await openSeasonPage(
    browser,
    setup("SITE", { reducedMotion: false, width: 1440, height: 900 }),
  );
  const gsap = watchGsap(page);
  for (const path of ["/", "/venues", `/venues/${VENUE_SLUG}`]) {
    await page.goto(path);
    await settle(page);
  }
  expect(await gsap.loaded()).toBe(false);
  expect(themeFiles(requests).some((p) => /phao-hoa|fireworks/.test(p))).toBe(false);
  await context.close();
});

// TC-1595(a): Tắt, AUTO ngoài mùa, TOGGLE trong mùa: không request hình Tết, không hình chèn vào DOM.
test.describe("TC-1595 (a) không dấu vết Tết khi Tắt / ngoài mùa / TOGGLE", () => {
  const cases: { name: string; seasons: unknown[]; now: Date }[] = [
    { name: "Tắt", seasons: [tetConfig("OFF", "SITE_FX")], now: IN_SEASON },
    {
      name: "AUTO ngoài mùa (13/02/2027)",
      seasons: [tetConfig("AUTO", "SITE_FX")],
      now: vnTime("2027-02-13T12:00:00"),
    },
    { name: "TOGGLE trong mùa", seasons: [tetConfig("ON", "TOGGLE")], now: IN_SEASON },
  ];
  for (const c of cases) {
    test(c.name, async ({ browser }) => {
      const { page, context, requests } = await openSeasonPage(browser, {
        now: c.now,
        seasons: c.seasons,
        reducedMotion: false,
        width: 1440,
        height: 900,
      });
      const gsap = watchGsap(page);
      for (const path of ["/", "/venues", `/venues/${VENUE_SLUG}`]) {
        await page.goto(path);
        await settle(page);
        await expect(page.locator("[data-season-inline] > *")).toHaveCount(0);
        await expect(page.locator("canvas[data-tet-fw]")).toHaveCount(0);
      }
      expect(themeFiles(requests)).toEqual([]);
      expect(await gsap.loaded()).toBe(false);
      await context.close();
    });
  }
});

// TC-1644: cặp câu đối của cụm sân ổn định theo slug, chỉ tải đúng 2 file (1 ở 375), không tải cả 12.
test("TC-1644 câu đối cụm sân: đúng cặp theo slug, ổn định khi tải lại, không tải cả 12", async ({
  browser,
}) => {
  const pair = coupletPairForSlug(VENUE_SLUG);
  const loaded: string[][] = [];
  for (const width of [1280, 1280, 375]) {
    const { page, context, requests } = await openSeasonPage(
      browser,
      setup("SITE", { width, height: 900, dark: loaded.length === 1 }),
    );
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await page.locator("[data-season-inline='couplet'][data-ready]").first().waitFor();
    loaded.push(
      themeFiles(requests)
        .map((p) => /cuon-[a-z-]+/.exec(p)?.[0])
        .filter((p): p is string => Boolean(p)),
    );
    await context.close();
  }
  expect(new Set(loaded[0])).toEqual(new Set([`cuon-${pair.left}`, `cuon-${pair.right}`]));
  expect(new Set(loaded[1])).toEqual(new Set(loaded[0])); // tải lại + Tối: cùng cặp
  expect(pair.left).not.toBe(pair.right);
  expect(loaded[2]).toEqual([`cuon-${pair.left}`]); // 375px chỉ cuộn trái
});

// TC-1645: dây lề chỉ ở /venues và /venues/[slug] khi viewport >= 1440 x 700.
test.describe("TC-1645 dây lề theo ngưỡng cửa sổ và theo trang", () => {
  const marginFiles = (requests: string[]) =>
    themeFiles(requests).filter((p) => /le-(trai|phai)/.test(p));
  const cases = [
    { path: `/venues/${VENUE_SLUG}`, width: 1440, height: 900, expected: true },
    { path: "/venues", width: 1440, height: 700, expected: true },
    { path: `/venues/${VENUE_SLUG}`, width: 1439, height: 900, expected: false },
    { path: `/venues/${VENUE_SLUG}`, width: 1440, height: 699, expected: false },
    { path: "/account", width: 1440, height: 900, expected: false },
  ];
  for (const c of cases) {
    test(`${c.path} ${c.width}x${c.height}: ${c.expected ? "có" : "không có"} lề`, async ({
      browser,
    }) => {
      const { page, context, requests } = await openSeasonPage(
        browser,
        setup("SITE", { width: c.width, height: c.height, role: "customer" }),
      );
      await page.goto(c.path);
      await settle(page);
      if (c.expected) {
        await page.locator("[data-season-inline='margin'][data-ready]").first().waitFor();
        expect(marginFiles(requests).length).toBeGreaterThanOrEqual(2);
      } else {
        expect(marginFiles(requests)).toEqual([]);
      }
      expect(await page.evaluate(noScrollX)).toBe(true);
      await context.close();
    });
  }
});

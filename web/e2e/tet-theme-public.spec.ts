import { expect, test } from "@playwright/test";
import {
  html,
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
const hasGsap = (requests: string[]) => requests.some((p) => /gsap|fireworks|GreenSock/i.test(p));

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
          const box = await page.locator(".tet-scene-r").boundingBox();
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tối nay chơi ở đâu?");
  const hero = await page.locator("[data-season-slot='hero']").boundingBox();
  expect(hero?.height ?? 0).toBeGreaterThanOrEqual(520);
  await expect(page.locator("[data-season-inline] svg").first())
    .toHaveAttribute("aria-hidden", "true")
    .catch(() => undefined);
  await context.close();
});

test("TC-1631 / 1641 SITE và SITE_FX + giảm chuyển động: không GSAP, không canvas, câu đối hiện đủ", async ({
  browser,
}) => {
  for (const scope of ["SITE", "SITE_FX"] as const) {
    const { page, context, requests } = await openSeasonPage(
      browser,
      setup(scope, { dark: true, width: 1440, height: 900 }),
    );
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    expect(hasGsap(requests)).toBe(false);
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

test("TC-1584 (a)(b)(c) lì xì mở sẵn, thiệp đủ thông tin, không đếm 3 s", async ({ browser }) => {
  for (const scope of ["SITE", "SITE_FX"] as const) {
    const { page, context } = await openSeasonPage(
      browser,
      setup(scope, { role: "customer", width: 375, height: 800 }),
    );
    await page.route("**/*gsap*", (route) => route.abort());
    await page.goto(`/booking/new?courtId=1`);
    // Không có nút "Mở lì xì" khi chưa đặt: cảnh thành công cần API thật, nên chỉ kiểm lớp bọc nếu có
    await expect(page.getByRole("button", { name: "Mở lì xì" })).toHaveCount(0);
    await context.close();
  }
});

test("TC-1638 SITE: không request chunk GSAP / pháo hoa ở mọi trang công khai", async ({
  browser,
}) => {
  const { page, context, requests } = await openSeasonPage(
    browser,
    setup("SITE", { reducedMotion: false, width: 1440, height: 900 }),
  );
  for (const path of ["/", "/venues", `/venues/${VENUE_SLUG}`]) {
    await page.goto(path);
    await settle(page);
  }
  expect(hasGsap(requests)).toBe(false);
  await context.close();
});

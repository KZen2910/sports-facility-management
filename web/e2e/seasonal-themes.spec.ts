import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Request as PwRequest,
} from "@playwright/test";
import { ACCOUNTS } from "./env";
import { ownSessionState } from "./season-support";
import {
  openAccountMenu,
  openVenueFromSearch,
  pickFirstFreeSlot,
  pickRecurringStartAllFree,
} from "./support";

// Chủ đề theo mùa (seasonal-themes): TC-344, 352..362, 366, 377..384, 395..398, 402, 406..410, 425..428,
// 436..440, 460..469, 472, 475. Viết theo docs/features/seasonal-themes/test-cases.md.
// KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR.
//
// Cách dựng cấu hình: root layout đọc cấu hình ở server Next qua data cache 60 giây, nên đổi cấu hình
// bằng PUT rồi tải lại sẽ KHÔNG thấy ngay. Vì vậy các bài kiểm giao diện chặn response HTML của trang
// (`page.route`) và thay nội dung `<script id="sfc-seasons">` bằng cấu hình cần thử, rồi đặt giờ giả
// bằng `page.clock.setFixedTime` (giờ VN). Phần chạy trên trình duyệt (script <head>, CSS, React) là
// thật. Các bài /admin/settings gọi API thật và trả cấu hình về mặc định ở `finally`.

type Mode = "AUTO" | "ON" | "OFF";
type Scope = "TOGGLE" | "SITE" | "SITE_FX";
type Role = "customer" | "staff" | "admin";

const MAR_15 = new Date("2027-03-15T12:00:00+07:00");
const NOEL_WINDOW = { start: { month: 12, day: 1 }, end: { month: 1, day: 6 } };
const VENUE_SLUG = "nha-thi-dau-binh-minh";

type SeasonSetup = {
  mode?: Mode;
  scope?: Scope;
  /** Mặc định 24/12/2026 (trong mùa Noel) */
  now?: Date;
  role?: Role;
  dark?: boolean;
  reducedMotion?: boolean;
  width?: number;
  height?: number;
  /** Đăng nhập phiên riêng (test đăng xuất không được giết phiên storageState dùng chung) */
  ownSession?: boolean;
};

type Opened = { page: Page; context: BrowserContext; requests: string[] };

// Kèm Tết TẮT để spec Noel không phụ thuộc ngày chạy (Tết "Tự động" mặc định thắng Noel trong 30/01–12/02).
function noelJson(mode: Mode, scope: Scope): string {
  const config = { id: "noel", mode, scope, ...NOEL_WINDOW, priority: 1 };
  const tet = { id: "tet", mode: "OFF", scope: "TOGGLE", priority: 0, calendar: "LUNAR" };
  return JSON.stringify([config, tet]).replace(/</g, "\\u003c");
}

/** Chặn HTML của trang, thay JSON cấu hình chủ đề bằng `json`. */
async function injectSeasons(page: Page, json: string) {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /(<script[^>]*id="sfc-seasons"[^>]*>)[\s\S]*?(<\/script>)/,
      (_all, open: string, close: string) => `${open}${json}${close}`,
    );
    const headers = { ...response.headers() };
    delete headers["content-encoding"];
    delete headers["transfer-encoding"];
    headers["content-length"] = String(Buffer.byteLength(body));
    return route.fulfill({ response, body, headers });
  });
}

async function openSeasonPage(browser: Browser, setup: SeasonSetup = {}): Promise<Opened> {
  const context = await browser.newContext({
    storageState: setup.role
      ? setup.ownSession
        ? await ownSessionState(setup.role)
        : ACCOUNTS[setup.role].file
      : undefined,
    colorScheme: setup.dark ? "dark" : "light",
    reducedMotion: setup.reducedMotion ? "reduce" : "no-preference",
    viewport: { width: setup.width ?? 1280, height: setup.height ?? 800 },
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    // Service worker (production) trả HTML qua fetch của chính nó, KHÔNG đi qua page.route: từ lần điều
    // hướng thứ hai trở đi cấu hình tiêm sẽ bị bỏ qua. Chặn để route luôn có hiệu lực.
    serviceWorkers: "block",
  });
  const theme = setup.dark ? "dark" : "light";
  await context.addInitScript((value) => {
    try {
      localStorage.setItem("sfc-theme", value);
    } catch {
      // bỏ qua
    }
  }, theme);
  const page = await context.newPage();
  const requests: string[] = [];
  page.on("request", (request: PwRequest) => requests.push(new URL(request.url()).pathname));
  // Chỉ giả giờ khi bài cần ngoài mùa (now); trong mùa dùng mode ON để giờ client = giờ server (đồng hồ lệch gây lỗi hydration ở trang chủ, có từ trước nhánh này)
  if (setup.now) await page.clock.setFixedTime(setup.now);
  await injectSeasons(page, noelJson(setup.mode ?? "ON", setup.scope ?? "SITE"));
  return { page, context, requests };
}

const html = (page: Page) => page.locator("html");
const snow = (page: Page) => page.locator("[data-season-snow]");
const noelPart = (page: Page) => page.locator('[data-season-part="noel"]');
const pseudo = (page: Page, selector: string, which: "::before" | "::after", prop: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, args) => getComputedStyle(el, args.which).getPropertyValue(args.prop), {
      which,
      prop,
    });
const noScrollX = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;
/** Mở menu người dùng ở thanh trên (dropdown ≥ 640px, ngăn kéo dưới 640px: helper chung của ui-shell). */
const openUserMenu = (page: Page) => openAccountMenu(page);
const themeToggle = (page: Page) => page.getByRole("switch", { name: "Giao diện tối" });

/** Mở `/venues` ở cấu hình đã dựng và chờ có thẻ cụm sân. */
async function gotoWithCards(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-season-slot="venue-card"]').first()).toBeVisible();
}

/**
 * Chờ trang yên: mạng rảnh rồi hai khung hình vẽ liên tiếp (thay cho waitForTimeout). Dùng trước khẳng
 * định "không có gì xuất hiện".
 */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}

/**
 * Trả Noel về mặc định bằng API (admin): dùng ở `finally` của các bài ghi cấu hình thật. Lưu ý: nếu
 * bản ghi chưa có (version 0) thì bỏ qua; sau khi một bài đã ghi, DB e2e còn lại một dòng `noel` với giá
 * trị mặc định (version tăng), không ảnh hưởng bài khác.
 */
async function resetNoel(context: BrowserContext) {
  const list = await context.request.get("/api/admin/seasonal-themes");
  const body = (await list.json()) as {
    data: { themes: Array<{ id: string; version: number }> };
  };
  const version = body.data.themes.find((t) => t.id === "noel")?.version ?? 0;
  if (version === 0) return;
  await context.request.put("/api/admin/seasonal-themes/noel", {
    data: { mode: "AUTO", scope: "TOGGLE", ...NOEL_WINDOW, version },
  });
}

async function runAxe(page: Page, rules: string[] = []) {
  const require = createRequire(path.resolve(__dirname, "..", "package.json"));
  const source = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  await page.evaluate(source);
  return page.evaluate(async (disabled) => {
    const axe = (
      window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<unknown> } }
    ).axe;
    const result = (await axe.run(document, {
      rules: Object.fromEntries(disabled.map((id) => [id, { enabled: false }])),
    })) as { violations: Array<{ id: string; impact: string | null }> };
    return result.violations.map((v) => `${v.id}:${v.impact}`);
  }, rules);
}

// ---------------------------------------------------------------------------------------------
test.describe("Cấu hình, script <head>, ba mức độ (khách chưa đăng nhập)", () => {
  test("TC-344: cấu hình hỏng → áp mặc định, trang vẫn hiện, không báo lỗi cho khách", async ({
    browser,
  }) => {
    // Lỗi phía máy chủ Next (API 500 / quá hạn) do TC-340 phủ ở Vitest; ở đây kiểm phía trình duyệt:
    // JSON nhúng hỏng → script dùng DEFAULT_SEASONS (Noel AUTO, chỉ nút gạt) lúc 24/12.
    const { page, context } = await openSeasonPage(browser);
    await page.unroute("**/*");
    await injectSeasons(page, '{"bad":1');
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(html(page)).toHaveAttribute("data-season", "noel");
    await expect(html(page)).toHaveAttribute("data-season-scope", "toggle");
    await expect(page.getByRole("alert").filter({ hasText: /lỗi/i })).toHaveCount(0);
    await context.close();
  });

  test("TC-352: data-season có trước khi hydrate, màu không đổi giữa khung đầu và sau hydrate", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.addInitScript(() => {
      const snap = () => {
        const root = document.documentElement;
        return {
          season: root.getAttribute("data-season"),
          scope: root.getAttribute("data-season-scope"),
          turf: getComputedStyle(root).getPropertyValue("--turf").trim(),
        };
      };
      const w = window as unknown as { __seasonSnaps: Record<string, unknown> };
      w.__seasonSnaps = {};
      document.addEventListener("DOMContentLoaded", () => {
        w.__seasonSnaps["dcl"] = snap();
        requestAnimationFrame(() => (w.__seasonSnaps["raf"] = snap()));
      });
    });
    for (const path of ["/", "/venues", `/venues/${VENUE_SLUG}`]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const snaps = await page.evaluate(
        () => (window as unknown as { __seasonSnaps: Record<string, unknown> }).__seasonSnaps,
      );
      const late = await page.evaluate(() => ({
        season: document.documentElement.getAttribute("data-season"),
        scope: document.documentElement.getAttribute("data-season-scope"),
        turf: getComputedStyle(document.documentElement).getPropertyValue("--turf").trim(),
      }));
      expect(snaps["dcl"], `${path} tại DOMContentLoaded`).toEqual(late);
      expect(snaps["raf"], `${path} ở khung hình đầu`).toEqual(late);
      expect(late.season, `${path}: data-season`).toBe("noel");
      expect(late.scope, `${path}: data-season-scope`).toBe("site_fx");
    }
    await context.close();
  });

  test("TC-353: chuyển trang phía client đổi data-season-area, không tải lại", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { role: "admin", scope: "SITE_FX" });
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-season-area", "public");
    await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
    await page
      .getByRole("link", { name: /tìm sân|cụm sân/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/venues/);
    await expect(html(page)).toHaveAttribute("data-season-area", "public");
    await openUserMenu(page);
    await page.getByRole("menuitem", { name: "Tổng quan" }).click();
    await expect(page).toHaveURL(/\/admin/);
    await expect(html(page)).toHaveAttribute("data-season-area", "back");
    await expect(html(page)).toHaveAttribute("data-season", "noel");
    expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(
      true,
    );
    await context.close();
  });

  test("TC-354: không có cảnh báo hydration ở mọi mức, Sáng và Tối", async ({ browser }) => {
    for (const scope of ["TOGGLE", "SITE", "SITE_FX"] as const) {
      for (const dark of [false, true]) {
        const { page, context } = await openSeasonPage(browser, { scope, dark });
        const errors: string[] = [];
        page.on("console", (message) => {
          if (/hydrat/i.test(message.text())) errors.push(message.text());
        });
        page.on("pageerror", (error) => {
          if (/hydrat/i.test(error.message)) errors.push(error.message);
        });
        await page.goto("/");
        await page.waitForLoadState("networkidle");
        expect(errors, `${scope} ${dark ? "Tối" : "Sáng"}`).toEqual([]);
        await context.close();
      }
    }
  });

  test("TC-355: mức Chỉ nút gạt: chỉ nút gạt có Noel, không tải CSS / hình, không tuyết", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, { scope: "TOGGLE" });
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-season-scope", "toggle");
    await expect(page.locator(".tt-noel").first()).toBeAttached();
    await expect(noelPart(page).first()).toBeHidden();
    expect(requests.filter((p) => p.startsWith("/themes/"))).toEqual([]);
    expect(await pseudo(page, '[data-season-slot="logo"]', "::before", "content")).toBe("none");
    expect(await pseudo(page, '[data-season-slot="nav"]', "::after", "content")).toBe("none");
    await expect(snow(page)).toHaveCount(0);
    await expect(page.locator("[data-season-confetti]")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await context.close();
  });

  test("TC-356: mức Cả trang, Sáng: trang trí có, màu đậm / tuyết / confetti không", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await gotoWithCards(page, "/");
    await expect(page.locator("#sfc-season-css")).toHaveCount(1);
    await expect(page.getByText("Mùa Giáng Sinh")).toBeVisible();
    expect(await pseudo(page, '[data-season-slot="logo"]', "::before", "content")).not.toBe("none");
    expect(await pseudo(page, '[data-season-slot="nav"]', "::after", "content")).not.toBe("none");
    expect(await pseudo(page, '[data-season-slot="search"]', "::before", "content")).not.toBe(
      "none",
    );
    expect(
      await pseudo(page, '[data-season-slot="venue-card"]', "::before", "background-image"),
    ).toContain("santa-hat");
    await expect(snow(page)).toHaveCount(0);
    await expect(page.locator("[data-season-confetti]")).toHaveCount(0);
    await context.close();

    // Màu đậm chỉ có ở SITE_FX: --turf ở SITE bằng khi tắt chủ đề
    const off = await openSeasonPage(browser, { mode: "OFF", scope: "SITE" });
    await off.page.goto("/");
    const turfOff = await off.page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--turf").trim(),
    );
    await off.context.close();
    const site = await openSeasonPage(browser, { scope: "SITE" });
    await site.page.goto("/");
    const turfSite = await site.page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--turf").trim(),
    );
    await site.context.close();
    expect(turfSite).toBe(turfOff);
  });

  test("TC-357: SITE_FX ở chế độ Sáng: không có tuyết ở bất kỳ đâu, kể cả Hero", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX" });
    await page.goto("/");
    await settle(page);
    await expect(snow(page)).toHaveCount(0);
    const snowfall = await page.evaluate(
      () =>
        document
          .getAnimations()
          .filter((a) => (a as CSSAnimation).animationName === "season-snowfall").length,
    );
    expect(snowfall).toBe(0);
    await expect(page.locator("#sfc-season-css")).toHaveCount(1);
    await context.close();
  });

  test("TC-358: SITE_FX ở chế độ Tối: có tuyết toàn trang và trang trí Cả trang", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark: true });
    await page.goto("/");
    await expect(snow(page)).toHaveCount(1);
    await expect(page.getByText("Mùa Giáng Sinh")).toBeVisible();
    expect(await pseudo(page, '[data-season-slot="logo"]', "::before", "content")).not.toBe("none");
    await context.close();
  });

  test("TC-359: ngoài mùa (15/03, AUTO): không data-season, 0 request /themes/*", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, {
      mode: "AUTO",
      scope: "SITE_FX",
      now: MAR_15,
      dark: true,
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(html(page)).not.toHaveAttribute("data-season", /.+/);
    expect(requests.filter((p) => p.startsWith("/themes/"))).toEqual([]);
    await expect(snow(page)).toHaveCount(0);
    await expect(page.getByText("Mùa Giáng Sinh")).toBeHidden();
    await expect(page.locator('[data-season-slot="venue-card"]').first()).toBeVisible();
    expect(await pseudo(page, '[data-season-slot="venue-card"]', "::before", "content")).toBe(
      "none",
    );
    await context.close();
  });

  test("TC-360: OFF trong mùa không có data-season; ON ngoài mùa có và đúng mức", async ({
    browser,
  }) => {
    const off = await openSeasonPage(browser, { mode: "OFF", scope: "SITE_FX" });
    await off.page.goto("/");
    await expect(html(off.page)).not.toHaveAttribute("data-season", /.+/);
    expect(off.requests.filter((p) => p.startsWith("/themes/"))).toEqual([]);
    await off.context.close();

    const on = await openSeasonPage(browser, { mode: "ON", scope: "SITE", now: MAR_15 });
    await on.page.goto("/");
    await expect(html(on.page)).toHaveAttribute("data-season", "noel");
    await expect(html(on.page)).toHaveAttribute("data-season-scope", "site");
    await on.context.close();
  });

  test("TC-361: /admin và /staff: có mũ logo, dây đèn; không tuyết (Sáng và Tối); /staff không thanh bên", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const admin = await openSeasonPage(browser, { role: "admin", scope: "SITE_FX", dark });
      await admin.page.goto("/admin");
      await expect(admin.page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(html(admin.page)).toHaveAttribute("data-season-area", "back");
      expect(await pseudo(admin.page, '[data-season-slot="logo"]', "::before", "content")).not.toBe(
        "none",
      );
      await expect(snow(admin.page)).toHaveCount(0);
      await expect(admin.page.locator('[data-season-slot="venue-cover"]')).toHaveCount(0);
      await admin.context.close();

      const staff = await openSeasonPage(browser, { role: "staff", scope: "SITE_FX", dark });
      await staff.page.goto("/staff");
      await expect(staff.page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(snow(staff.page)).toHaveCount(0);
      await expect(staff.page.locator('[data-season-slot="sidebar"]')).toHaveCount(0);
      await staff.context.close();
    }
  });

  test("TC-362: mức Cả trang: đúng 1 request noel.css, immutable; không chunk tuyết / confetti", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, { scope: "SITE" });
    const cssResponse = page.waitForResponse(
      (r) => r.url().endsWith("/themes/noel.css") || /\/themes\/noel\.css\?/.test(r.url()),
    );
    await page.goto("/");
    const response = await cssResponse;
    expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    await page.waitForLoadState("networkidle");
    expect(requests.filter((p) => p === "/themes/noel.css")).toHaveLength(1);
    expect(requests.filter((p) => /season-snow|season-confetti/.test(p))).toEqual([]);
    for (const asset of requests.filter((p) => p.startsWith("/themes/noel/"))) {
      expect(asset).toMatch(/\.v\d+\.svg$/);
    }
    await context.close();
  });

  test("TC-366: bố cục không đổi giữa tắt chủ đề và SITE_FX (h1, ô tìm kiếm, nav)", async ({
    browser,
  }) => {
    const measure = async (page: Page) =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const el = document.querySelector(selector);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
        };
        return { h1: box("h1"), search: box('[data-season-slot="search"]'), nav: box("header") };
      });
    const plain = await openSeasonPage(browser, { mode: "OFF", scope: "SITE_FX" });
    await plain.page.goto("/");
    await plain.page.waitForLoadState("networkidle");
    const before = await measure(plain.page);
    await plain.context.close();
    const fx = await openSeasonPage(browser, { scope: "SITE_FX" });
    await fx.page.goto("/");
    await fx.page.waitForLoadState("networkidle");
    const after = await measure(fx.page);
    await fx.context.close();
    // Cho phép lệch ≤ 1px do làm tròn toạ độ lẻ (vd 264,5); lệch bố cục thật lớn hơn nhiều.
    for (const key of ["h1", "search", "nav"] as const) {
      expect(after[key], `${key} có mặt`).not.toBeNull();
      after[key]?.forEach((value, i) => {
        expect(
          Math.abs(value - (before[key]?.[i] ?? Number.NaN)),
          `${key}[${i}]`,
        ).toBeLessThanOrEqual(1);
      });
    }
  });

  test("TC-377: đổi Sáng ↔ Tối bằng nút gạt: tuyết gỡ / gắn lại, không tải lại trang", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark: true });
    await page.goto("/");
    await expect(snow(page)).toHaveCount(1);
    let navigations = 0;
    page.on("framenavigated", () => (navigations += 1));
    await themeToggle(page).click();
    await expect(snow(page)).toHaveCount(0);
    await themeToggle(page).click();
    await expect(snow(page)).toHaveCount(1);
    expect(navigations).toBe(0);
    await context.close();
  });

  test("TC-378: Tối + giảm chuyển động: không tuyết, không tải chunk tuyết", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, {
      scope: "SITE_FX",
      dark: true,
      reducedMotion: true,
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(snow(page)).toHaveCount(0);
    expect(requests.filter((p) => /season-snow/.test(p))).toEqual([]);
    await context.close();
  });

  test("TC-379: chunk tuyết chỉ tải khi đủ 4 điều kiện", async ({ browser }) => {
    const chunkLoaded = async (setup: SeasonSetup, path = "/") => {
      const { page, context, requests } = await openSeasonPage(browser, setup);
      if (setup.role) await page.goto("/");
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await settle(page);
      const hasSnow = await snow(page).count();
      await context.close();
      return { hasSnow, chunk: requests.some((p) => /season-snow/.test(p)) };
    };
    expect(await chunkLoaded({ scope: "SITE", dark: true })).toEqual({ hasSnow: 0, chunk: false });
    expect(await chunkLoaded({ scope: "SITE_FX", dark: false })).toEqual({
      hasSnow: 0,
      chunk: false,
    });
    expect(await chunkLoaded({ scope: "SITE_FX", dark: true, role: "admin" }, "/admin")).toEqual({
      hasSnow: 0,
      chunk: false,
    });
    expect(await chunkLoaded({ scope: "SITE_FX", dark: true, reducedMotion: true })).toEqual({
      hasSnow: 0,
      chunk: false,
    });
    const full = await chunkLoaded({ scope: "SITE_FX", dark: true });
    expect(full.hasSnow).toBe(1);
  });

  test("TC-380: bấm, nhập và cuộn xuyên lớp tuyết", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark: true });
    await page.goto("/");
    await expect(snow(page)).toHaveCount(1);
    const submit = page.getByRole("button", { name: /tìm sân/i }).first();
    await expect(submit).toBeVisible();
    await submit.click();
    await expect(page).toHaveURL(/\/venues/);
    const search = page.getByRole("searchbox", { name: "Tên hoặc địa chỉ" });
    if (await search.isVisible()) {
      await search.fill("Bình Minh");
      await expect(search).toHaveValue("Bình Minh");
    }
    await page.mouse.wheel(0, 600);
    await context.close();
  });

  test("TC-381: 375px, SITE_FX Tối: không cuộn ngang, ≤ 25 bông", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE_FX",
      dark: true,
      width: 375,
      height: 667,
    });
    for (const path of ["/", "/venues", "/booking/new"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(noScrollX), `${path} tràn ngang`).toBe(true);
      const flakes = await page.locator("[data-season-snow] > span").count();
      expect(flakes).toBeLessThanOrEqual(25);
    }
    await context.close();
  });

  test("TC-382: 1280px, SITE_FX Tối: ≤ 50 bông", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark: true });
    await page.goto("/");
    await expect(snow(page)).toHaveCount(1);
    const flakes = await page.locator("[data-season-snow] > span").count();
    expect(flakes).toBeGreaterThan(0);
    expect(flakes).toBeLessThanOrEqual(50);
    await context.close();
  });

  test("TC-383: tab ẩn thì tuyết tạm dừng, hiện lại thì chạy tiếp", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark: true });
    await page.goto("/");
    await expect(snow(page)).toHaveCount(1);
    const setHidden = (hidden: boolean) =>
      page.evaluate((value) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await setHidden(true);
    await expect(snow(page)).toHaveAttribute("data-paused", "");
    await expect(snow(page).locator("> span").first()).toHaveCSS("animation-play-state", "paused");
    await setHidden(false);
    await expect(snow(page)).not.toHaveAttribute("data-paused", /.*/);
    await context.close();
  });

  test("TC-384: tuyết không xuất hiện trong cây trợ năng", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark: true });
    await page.goto("/");
    await expect(snow(page)).toHaveCount(1);
    await expect(snow(page)).toHaveAttribute("aria-hidden", "true");
    const tree = await page.locator("body").ariaSnapshot();
    expect(tree.toLowerCase()).not.toContain("tuyết");
    expect(tree.toLowerCase()).not.toContain("snow");
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("Rái Cá, màu, trợ năng, thẻ cụm sân (khách chưa đăng nhập)", () => {
  test("TC-402: mũ / khăn / hộp quà Rái Cá chỉ hiện ở mức Cả trang trong mùa", async ({
    browser,
  }) => {
    const cases: Array<[string, SeasonSetup, boolean]> = [
      ["TOGGLE", { scope: "TOGGLE" }, false],
      ["ngoài mùa", { mode: "AUTO", scope: "SITE", now: MAR_15 }, false],
      ["OFF", { mode: "OFF", scope: "SITE" }, false],
      ["SITE", { scope: "SITE" }, true],
    ];
    for (const [name, setup, visible] of cases) {
      const { page, context } = await openSeasonPage(browser, setup);
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      const parts = noelPart(page);
      if (await parts.count()) {
        const shown = await parts.evaluateAll((els) =>
          els.some((el) => getComputedStyle(el).display !== "none"),
        );
        expect(shown, name).toBe(visible);
      } else {
        expect(visible, `${name}: không thấy nút Rái Cá`).toBe(false);
      }
      await context.close();
    }
  });

  test("TC-436: axe không có lỗi tương phản ở /, /venues/<slug> với SITE_FX Sáng và Tối", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      for (const path of ["/", `/venues/${VENUE_SLUG}`]) {
        const { page, context } = await openSeasonPage(browser, { scope: "SITE_FX", dark });
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const violations = await runAxe(page);
        expect(
          violations.filter((v) => v.startsWith("color-contrast")),
          `${path} ${dark ? "Tối" : "Sáng"}`,
        ).toEqual([]);
        await context.close();
      }
    }
  });

  test("TC-437: màu chính, nhãn trạng thái, tên cụm sân, h1 giống khi tắt chủ đề", async ({
    browser,
  }) => {
    const readColors = async (setup: SeasonSetup) => {
      const { page, context } = await openSeasonPage(browser, setup);
      await gotoWithCards(page, "/venues");
      const colors = await page.evaluate(() => {
        const color = (selector: string) => {
          const el = document.querySelector(selector);
          return el ? getComputedStyle(el).color : null;
        };
        const root = getComputedStyle(document.documentElement);
        return {
          primary: root.getPropertyValue("--primary").trim(),
          destructive: root.getPropertyValue("--destructive").trim(),
          border: root.getPropertyValue("--border").trim(),
          h1: color("h1"),
          cardTitle: color(
            '[data-season-slot="venue-card"] h2, [data-season-slot="venue-card"] h3',
          ),
        };
      });
      await context.close();
      return colors;
    };
    const off = await readColors({ mode: "OFF", scope: "SITE_FX" });
    const fx = await readColors({ scope: "SITE_FX" });
    expect(fx).toEqual(off);
  });

  test("TC-438: giảm chuyển động: không animation trang trí; tuyết đọng tĩnh vẫn hiện (Tối)", async ({
    browser,
  }) => {
    for (const scope of ["SITE", "SITE_FX"] as const) {
      const { page, context } = await openSeasonPage(browser, {
        scope,
        dark: true,
        reducedMotion: true,
      });
      await gotoWithCards(page, "/");
      const running = await page.evaluate(() =>
        document
          .getAnimations()
          .map((a) => (a as CSSAnimation).animationName)
          .filter((name) => /season/.test(name ?? "")),
      );
      expect(running, scope).toEqual([]);
      expect(await pseudo(page, '[data-season-slot="nav"]', "::after", "content")).not.toBe("none");
      expect(
        await pseudo(page, '[data-season-slot="venue-cover"]', "::after", "background-image"),
      ).toContain("radial-gradient");
      await context.close();
    }
  });

  test("TC-439: trang trí không chặn thao tác; 375px không cuộn ngang ở /, /venues", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "SITE_FX",
      dark: true,
      width: 375,
      height: 667,
    });
    for (const path of ["/", "/venues"]) {
      await gotoWithCards(page, path).catch(() => page.goto(path));
      expect(await page.evaluate(noScrollX), `${path} tràn ngang`).toBe(true);
      const decorations = page.locator('[data-season-part="noel"]');
      const count = await decorations.count();
      for (let i = 0; i < count; i += 1) {
        const el = decorations.nth(i);
        await expect(el).toHaveAttribute("aria-hidden", "true");
      }
    }
    const pointer = await page
      .locator('[data-season-slot="venue-card"]')
      .first()
      .evaluate((el) => getComputedStyle(el, "::before").pointerEvents);
    expect(pointer).toBe("none");
    await context.close();
  });

  test("TC-440: CLS của SITE và SITE_FX Tối không lớn hơn khi tắt chủ đề", async ({ browser }) => {
    const measureCls = async (setup: SeasonSetup) => {
      const { page, context } = await openSeasonPage(browser, setup);
      await page.addInitScript(() => {
        const w = window as unknown as { __cls: number };
        w.__cls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
            if (!shift.hadRecentInput) w.__cls += shift.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await settle(page);
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      await context.close();
      return cls;
    };
    const base = await measureCls({ mode: "OFF", scope: "SITE" });
    expect(await measureCls({ scope: "SITE" })).toBeLessThanOrEqual(base + 0.01);
    expect(await measureCls({ scope: "SITE_FX", dark: true })).toBeLessThanOrEqual(base + 0.01);
  });

  test("TC-460: mọi thẻ cụm sân có mũ nhô lên trên mép thẻ (1280px)", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await gotoWithCards(page, "/venues");
    const result = await page.locator('[data-season-slot="venue-card"]').evaluateAll((cards) =>
      cards.map((card) => {
        const style = getComputedStyle(card, "::before");
        return {
          image: style.backgroundImage.includes("santa-hat"),
          top: Number.parseFloat(style.top),
          position: style.position,
        };
      }),
    );
    expect(result.length).toBeGreaterThanOrEqual(2);
    for (const item of result) {
      expect(item.image).toBe(true);
      expect(item.position).toBe("absolute");
      expect(item.top).toBeLessThan(0);
    }
    const gridPadding = await page
      .locator('[data-season-slot="venue-card"]')
      .first()
      .evaluate((el) =>
        Number.parseFloat(
          getComputedStyle(el.closest("[data-season-slot=venue-grid]") as Element).paddingTop,
        ),
      );
    expect(gridPadding).toBeGreaterThan(0);
    await context.close();
  });

  test("TC-461 (sửa theo noel-nang-cao TC-458, 511): bàn phím tới thẻ: mũ vẫn trên thẻ, vòng focus vẽ đè lên mũ; hover mũ đi theo thẻ", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await gotoWithCards(page, "/venues");
    const card = page.locator('[data-season-slot="venue-card"]').first();
    await card.getByRole("link").first().focus();
    expect(await pseudo(page, '[data-season-slot="venue-card"]', "::before", "z-index")).toBe("1");
    expect(await pseudo(page, '[data-season-slot="venue-card"]', "::after", "z-index")).toBe("2");
    expect(await pseudo(page, '[data-season-slot="venue-card"]', "::after", "content")).not.toBe(
      "none",
    );
    await card.hover();
    const transform = await pseudo(
      page,
      '[data-season-slot="venue-card"]',
      "::before",
      "transform",
    );
    expect(transform).not.toBe("none");
    await context.close();
  });

  test("TC-462 (sửa theo noel-nang-cao TC-514): mũ lớn ở lớp bọc venue-hero-hat, không còn mũ trong góc ảnh bìa", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE" });
    await page.goto(`/venues/${VENUE_SLUG}`);
    await expect(page.locator('[data-season-slot="venue-hero-cover"]')).toBeVisible();
    expect(await pseudo(page, '[data-season-slot="venue-hero-cover"]', "::before", "content")).toBe(
      "none",
    );
    expect(
      await pseudo(page, '[data-season-slot="venue-hero-hat"]', "::before", "background-image"),
    ).toContain("santa-hat");
    await context.close();
  });

  test("TC-463: tuyết đọng góc ảnh theo Tối / Sáng / mức / khu vực / giảm chuyển động", async ({
    browser,
  }) => {
    const hasSnowCap = async (setup: SeasonSetup, path = "/venues") => {
      const { page, context } = await openSeasonPage(browser, setup);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const target = page.locator(
        '[data-season-slot="venue-cover"], [data-season-slot="venue-hero-cover"]',
      );
      const present = (await target.count()) > 0;
      const value = present
        ? await target.first().evaluate((el) => getComputedStyle(el, "::after").backgroundImage)
        : "none";
      await context.close();
      return value.includes("radial-gradient");
    };
    expect(await hasSnowCap({ scope: "SITE", dark: true })).toBe(true);
    expect(await hasSnowCap({ scope: "SITE", dark: true }, `/venues/${VENUE_SLUG}`)).toBe(true);
    expect(await hasSnowCap({ scope: "SITE", dark: false })).toBe(false);
    expect(await hasSnowCap({ scope: "TOGGLE", dark: true })).toBe(false);
    expect(await hasSnowCap({ scope: "SITE", dark: true, reducedMotion: true })).toBe(true);
  });

  test("TC-465: ngoài mùa / OFF / TOGGLE: 0 request /themes/noel*", async ({ browser }) => {
    const cases: SeasonSetup[] = [
      { mode: "AUTO", scope: "SITE_FX", now: MAR_15 },
      { mode: "OFF", scope: "SITE" },
      { mode: "ON", scope: "TOGGLE" },
    ];
    for (const setup of cases) {
      const { page, context, requests } = await openSeasonPage(browser, setup);
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      expect(
        requests.filter((p) => p.startsWith("/themes/")),
        JSON.stringify(setup),
      ).toEqual([]);
      await context.close();
    }
  });

  test("TC-466 (sửa theo noel-nang-cao): cảnh Hero (≥ lg) thay cây thông cũ, trạng thái rỗng /venues, footer; không cuộn ngang", async ({
    browser,
  }) => {
    const wide = await openSeasonPage(browser, { scope: "SITE" });
    await wide.page.goto("/");
    await expect(wide.page.locator('[data-season-deco="hero-scene"]')).toBeVisible();
    expect(await pseudo(wide.page, '[data-season-slot="hero"]', "::after", "content")).toBe("none");
    expect(await pseudo(wide.page, '[data-season-slot="footer"]', "::after", "content")).not.toBe(
      "none",
    );
    await wide.page.goto("/venues?q=khong-co-cum-san-nao-ten-nhu-the");
    const empty = wide.page.locator('[data-season-slot="venues-empty"]');
    await expect(empty).toBeVisible();
    expect(
      await pseudo(wide.page, '[data-season-slot="venues-empty"]', "::before", "content"),
    ).not.toBe("none");
    const clear = empty.getByRole("link", { name: "Xoá bộ lọc" });
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(wide.page).toHaveURL(/\/venues(\?.*)?$/);
    await wide.context.close();

    const narrow = await openSeasonPage(browser, { scope: "SITE", width: 375, height: 667 });
    await narrow.page.goto("/");
    await expect(narrow.page.locator('[data-season-deco="hero-scene"]')).toBeHidden();
    expect(await narrow.page.evaluate(noScrollX)).toBe(true);
    await narrow.context.close();
  });

  test("TC-467 (sửa theo noel-nang-cao): tất + kẹo gậy ở bộ lọc /venues, nhành nhựa ruồi đầu trang /account (≥ lg); không ở /venues/<slug>", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "SITE", role: "customer" });
    await page.goto("/venues");
    expect(await pseudo(page, '[data-season-slot="filters"]', "::before", "content")).not.toBe(
      "none",
    );
    await page.goto("/account");
    await expect(page.locator('[data-season-slot="page-head"]')).toBeAttached();
    expect(await pseudo(page, '[data-season-slot="page-head"]', "::after", "content")).not.toBe(
      "none",
    );
    await page.goto(`/venues/${VENUE_SLUG}`);
    await expect(page.locator('[data-season-slot="filters"]')).toHaveCount(0);
    await context.close();
  });

  test("TC-468: /admin: mục đang chọn thanh bên có nền accent-soft; nền thanh bên không đổi", async ({
    browser,
  }) => {
    const readSidebar = async (setup: SeasonSetup) => {
      const { page, context } = await openSeasonPage(browser, { ...setup, role: "admin" });
      await page.goto("/admin/tasks");
      const sidebar = page.locator('[data-season-slot="sidebar"]');
      await expect(sidebar).toBeVisible();
      const current = sidebar.locator('[aria-current="page"]');
      const data = await current.evaluate((el) => ({
        background: getComputedStyle(el).backgroundColor,
        color: getComputedStyle(el).color,
      }));
      const sidebarBackground = await sidebar.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      await context.close();
      return { ...data, sidebarBackground };
    };
    const off = await readSidebar({ mode: "OFF", scope: "SITE" });
    const on = await readSidebar({ scope: "SITE" });
    expect(on.sidebarBackground).toBe(off.sidebarBackground);
    expect(on.color).toBe(off.color);
    expect(on.background).not.toBe(off.background);
  });

  test("TC-469: NV-A ở /staff và /staff/tasks: không thanh bên, không tuyết; có mũ logo", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, {
        role: "staff",
        scope: "SITE_FX",
        dark,
      });
      for (const path of ["/staff", "/staff/tasks"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator('[data-season-slot="sidebar"]')).toHaveCount(0);
        await expect(snow(page)).toHaveCount(0);
        expect(await pseudo(page, '[data-season-slot="logo"]', "::before", "content")).not.toBe(
          "none",
        );
      }
      await context.close();
    }
  });

  test("TC-472: Rái Cá trong mùa ôm hộp quà (quả bóng ẩn); ngoài mùa thấy quả bóng", async ({
    browser,
  }) => {
    const partsVisible = async (setup: SeasonSetup) => {
      const { page, context } = await openSeasonPage(browser, setup);
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      const noel = await noelPart(page).evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).display !== "none"),
      );
      const off = await page
        .locator('[data-season-part="off"]')
        .evaluateAll((els) => els.map((el) => getComputedStyle(el).display !== "none"));
      await context.close();
      return { noel, off };
    };
    const inSeason = await partsVisible({ scope: "SITE" });
    const outOfSeason = await partsVisible({ mode: "AUTO", scope: "SITE", now: MAR_15 });
    expect(inSeason.noel.every(Boolean) || inSeason.noel.length === 0).toBe(true);
    expect(inSeason.off.some(Boolean)).toBe(false);
    expect(outOfSeason.noel.some(Boolean)).toBe(false);
    expect(outOfSeason.off.length === 0 || outOfSeason.off.some(Boolean)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("Phân quyền và xem trước (khách, nhân viên)", () => {
  test("TC-409: Khách và NV-A không có nút Xem trước; tham số URL không bật chủ đề", async ({
    browser,
  }) => {
    for (const role of ["customer", "staff"] as const) {
      const context = await browser.newContext({
        storageState: ACCOUNTS[role].file,
        timezoneId: "Asia/Ho_Chi_Minh",
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(MAR_15);
      await injectSeasons(page, noelJson("AUTO", "TOGGLE"));
      for (const path of [
        role === "customer" ? "/account" : "/staff",
        "/?season=noel",
        "/?preview=noel&scope=site_fx",
      ]) {
        await page.goto(path);
        await expect(page.getByRole("button", { name: /xem trước/i })).toHaveCount(0);
        await expect(html(page)).not.toHaveAttribute("data-season", /.+/);
        await expect(html(page)).not.toHaveAttribute("data-season-preview");
      }
      await context.close();
    }
  });

  test("TC-410: khách tự ghi sessionStorage chỉ đổi hình trên máy họ, không request ghi", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "customer",
      mode: "AUTO",
      scope: "TOGGLE",
      now: MAR_15,
    });
    const writes: string[] = [];
    page.on("request", (request) => {
      if (/seasonal-themes/.test(request.url()) && request.method() !== "GET") {
        writes.push(request.method());
      }
    });
    await page.goto("/");
    await page.evaluate(() =>
      sessionStorage.setItem(
        "sfc-season-preview",
        JSON.stringify({ id: "noel", scope: "SITE_FX" }),
      ),
    );
    await page.reload();
    await expect(html(page)).toHaveAttribute("data-season", "noel");
    expect(writes).toEqual([]);
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("Đặt sân và confetti (khách đăng nhập)", () => {
  test.use({ storageState: ACCOUNTS.customer.file });

  const VENUE = "Sân thể thao Ánh Dương"; // Hoàng Hôn là cụm ngừng hoạt động (không có trong danh sách)
  const DAYS_AHEAD = 12;

  async function openConfirm(page: Page, days = DAYS_AHEAD, venue = VENUE) {
    await openVenueFromSearch(page, venue);
    await pickFirstFreeSlot(page, days);
  }

  async function seasonFx(page: Page, scope: Scope = "SITE_FX") {
    // Không giả giờ: luồng đặt sân dùng ngày thật của máy chủ; mode ON không cần đồng hồ
    await injectSeasons(page, noelJson("ON", scope));
  }

  const confetti = (page: Page) => page.locator("[data-season-confetti]");

  test("TC-395, 397: đặt một lần: confetti bắn 1 lần, không cản nút; F5 và back không bắn lại", async ({
    page,
  }) => {
    await seasonFx(page);
    await openConfirm(page);
    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    await expect(confetti(page)).toHaveCount(1);
    await expect(confetti(page)).toHaveAttribute("aria-hidden", "true");
    const link = page.getByRole("link", { name: "Xem đơn của tôi" });
    await expect(link).toBeVisible();
    expect(await confetti(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    await expect(confetti(page)).toHaveCount(0, { timeout: 4500 });
    await settle(page);
    await expect(confetti(page)).toHaveCount(0);

    // Cùng đơn quay lại màn hình thành công: khoá sessionStorage nhớ, không bắn lại
    const keys = await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:booking:")),
    );
    expect(keys).toHaveLength(1);
    // Màn hình thành công chỉ sống trong bộ nhớ trang: bấm link trước, F5 sau (F5 làm mất link).
    await link.click();
    await expect(page).toHaveURL(/\/account\/bookings/);
    await page.goBack();
    await settle(page);
    await expect(confetti(page)).toHaveCount(0);
    await page.reload();
    await settle(page);
    await expect(confetti(page)).toHaveCount(0);
  });

  test("TC-396: đặt định kỳ 4 buổi: bắn đúng 1 lần cho cả chuỗi; F5 không bắn lại", async ({
    page,
  }) => {
    await seasonFx(page);
    await openConfirm(page, DAYS_AHEAD, "Sân cầu lông Đêm Xanh");
    await page.getByRole("radio", { name: "Định kỳ hằng tuần" }).click();
    await page.getByLabel("Số tuần").selectOption({ label: "4 tuần" });
    await pickRecurringStartAllFree(page, 4);
    await page.getByRole("button", { name: "Xác nhận đặt 4 buổi" }).click();
    await expect(page.getByRole("heading", { name: "Đặt chuỗi định kỳ thành công" })).toBeVisible();
    await expect(confetti(page)).toHaveCount(1);
    const keys = await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:")),
    );
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^sfc-confetti:series:\d+$/);
    await expect(confetti(page)).toHaveCount(0, { timeout: 4500 });
    await page.reload();
    await expect(confetti(page)).toHaveCount(0);
  });

  test("TC-398: 409 trùng giờ, mức Cả trang, giảm chuyển động: không confetti", async ({
    page,
    browser,
  }) => {
    // 409 giả để không phụ thuộc đơn người khác
    await seasonFx(page);
    await page.route("**/api/bookings", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "BOOKING_CONFLICT", message: "Trùng giờ" } }),
      });
    });
    await openConfirm(page);
    await page.getByRole("button", { name: "Xác nhận đặt sân" }).click();
    await expect(page.getByText(/Khung giờ này đã có người đặt/).first()).toBeVisible();
    await expect(confetti(page)).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-confetti:")),
      ),
    ).toEqual([]);

    // Mức Cả trang và giảm chuyển động: trả 201 giả, vẫn không confetti
    for (const variant of [
      { scope: "SITE" as const },
      { scope: "SITE_FX" as const, reduced: true },
    ]) {
      const context: BrowserContext = await browser.newContext({
        storageState: ACCOUNTS.customer.file,
        reducedMotion: variant.reduced ? "reduce" : "no-preference",
      });
      const other = await context.newPage();
      await seasonFx(other, variant.scope);
      await other.route("**/api/bookings", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const start = new Date(Date.now() + 5 * 86_400_000);
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            data: {
              id: 990000 + (variant.reduced ? 2 : 1),
              courtId: 1,
              startAt: start.toISOString(),
              endAt: new Date(start.getTime() + 3_600_000).toISOString(),
              totalPrice: "300000",
              status: "CONFIRMED",
              court: { id: 1, name: "Sân 1", sport: { id: 1, name: "Bóng đá mini" } },
              venue: { id: 1, slug: "x", name: VENUE, address: "1 Đường A" },
            },
          }),
        });
      });
      await openConfirm(other);
      await other.getByRole("button", { name: "Xác nhận đặt sân" }).click();
      await expect(other.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
      await settle(other);
      await expect(confetti(other)).toHaveCount(0);
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("Quản lý: /admin/settings và xem trước", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  test("TC-406: xem trước SITE_FX ngoài mùa ở nhiều trang, rồi Tắt xem trước", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "admin",
      mode: "AUTO",
      scope: "TOGGLE",
      now: MAR_15,
    });
    await page.goto("/admin/settings");
    const card = page.getByRole("form", { name: "Noel" });
    await card.locator('input[name="scope"][value="SITE_FX"]').check();
    await card.getByRole("button", { name: "Xem trước" }).click();
    await expect(html(page)).toHaveAttribute("data-season-preview");
    await expect(html(page)).toHaveAttribute("data-season-scope", "site_fx");
    await expect(page.getByText(/Đang xem trước chủ đề Noel/)).toBeVisible();
    for (const path of ["/", "/venues"]) {
      await page.goto(path);
      await expect(html(page)).toHaveAttribute("data-season", "noel");
      await expect(html(page)).toHaveAttribute("data-season-scope", "site_fx");
      await expect(page.getByText(/Đang xem trước chủ đề Noel/)).toBeVisible();
    }
    await page.getByRole("button", { name: "Tắt xem trước" }).click();
    await expect(html(page)).not.toHaveAttribute("data-season", /.+/);
    await expect(page.getByText(/Đang xem trước chủ đề Noel/)).toHaveCount(0);
    await context.close();
  });

  test("TC-407, 475: xem trước theo tab: tab độc lập không có; tab mở từ trang đó thừa hưởng", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "admin",
      mode: "AUTO",
      scope: "TOGGLE",
      now: MAR_15,
    });
    await page.goto("/admin/settings");
    await page
      .getByRole("form", { name: "Noel" })
      .getByRole("button", { name: "Xem trước" })
      .click();
    await expect(html(page)).toHaveAttribute("data-season-preview");

    // Tab độc lập (nhập URL): không có xem trước
    const independent = await context.newPage();
    await independent.clock.setFixedTime(MAR_15);
    await injectSeasons(independent, noelJson("AUTO", "TOGGLE"));
    await independent.goto("/");
    await expect(html(independent)).not.toHaveAttribute("data-season-preview");
    await expect(html(independent)).not.toHaveAttribute("data-season", /.+/);

    // Ngữ cảnh khác (ẩn danh): không có
    const other = await openSeasonPage(browser, { mode: "AUTO", scope: "TOGGLE", now: MAR_15 });
    await other.page.goto("/");
    await expect(html(other.page)).not.toHaveAttribute("data-season-preview");
    await other.context.close();

    // Tab mở TỪ trang đang xem trước (window.open): sessionStorage được sao chép (Q21)
    const [child] = await Promise.all([
      context.waitForEvent("page"),
      page.evaluate(() => window.open("/", "_blank")),
    ]);
    await child.waitForLoadState("domcontentloaded");
    await expect(html(child)).toHaveAttribute("data-season-preview");
    await context.close();
  });

  test("TC-408: đăng xuất xoá khoá xem trước", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "admin",
      ownSession: true,
      mode: "AUTO",
      scope: "TOGGLE",
      now: MAR_15,
    });
    await page.goto("/admin/settings");
    await page
      .getByRole("form", { name: "Noel" })
      .getByRole("button", { name: "Xem trước" })
      .click();
    await expect(html(page)).toHaveAttribute("data-season-preview");
    await openUserMenu(page);
    await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
    await expect(page).toHaveURL(/\/login|\/$/);
    expect(await page.evaluate(() => sessionStorage.getItem("sfc-season-preview"))).toBeNull();
    await context.close();
  });

  test("TC-426: Lưu ngày kết thúc: toast, tab hiện tại áp ngay", async ({ page, context }) => {
    try {
      await page.goto("/admin/settings");
      const card = page.getByRole("form", { name: "Noel" });
      await card.getByLabel("Ngày kết thúc").fill("10/01");
      await card.getByRole("button", { name: "Lưu" }).click();
      await expect(page.getByText(/Đã lưu cấu hình chủ đề/)).toBeVisible();
      // <script> không có innerText: đọc textContent
      await expect
        .poll(() => page.evaluate(() => document.getElementById("sfc-seasons")?.textContent ?? ""))
        .toMatch(/"end":\{"month":1,"day":10\}/);
    } finally {
      await resetNoel(context);
    }
  });

  test("TC-427: hai Quản lý cùng sửa: người lưu sau thấy 409 và nút Tải lại", async ({
    page,
    browser,
    context,
  }) => {
    const second = await browser.newContext({ storageState: ACCOUNTS.admin.file });
    const other = await second.newPage();
    try {
      await page.goto("/admin/settings");
      await other.goto("/admin/settings");
      await expect(other.getByRole("form", { name: "Noel" })).toBeVisible();
      await expect(page.getByRole("form", { name: "Noel" })).toBeVisible();

      const first = page.getByRole("form", { name: "Noel" });
      await first.getByLabel("Ngày kết thúc").fill("12/01");
      await first.getByRole("button", { name: "Lưu" }).click();
      await expect(page.getByText(/Đã lưu cấu hình chủ đề/)).toBeVisible();

      const stale = other.getByRole("form", { name: "Noel" });
      await stale.getByLabel("Ngày kết thúc").fill("08/01");
      await stale.getByRole("button", { name: "Lưu" }).click();
      await expect(other.getByText(/vừa được người khác thay đổi/)).toBeVisible();
      await expect(other.getByRole("button", { name: /tải lại/i })).toBeVisible();
      await other.getByRole("button", { name: /tải lại/i }).click();
      await expect(
        other.getByRole("form", { name: "Noel" }).getByLabel("Ngày kết thúc"),
      ).toHaveValue("12/01");
    } finally {
      await second.close();
      await resetNoel(context);
    }
  });

  test("TC-428: 375px: không cuộn ngang, ô ngày cao ≥ 44px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/admin/settings");
    const card = page.getByRole("form", { name: "Noel" });
    await expect(card).toBeVisible();
    expect(await page.evaluate(noScrollX)).toBe(true);
    for (const label of ["Ngày bắt đầu", "Ngày kết thúc"]) {
      const box = await card.getByLabel(label).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("Quyền truy cập /admin/settings (TC-425)", () => {
  test("chưa đăng nhập: chuyển tới /login", async ({ page }) => {
    await page.goto("/admin/settings");
    await expect(page).toHaveURL(/\/login/);
  });

  for (const role of ["customer", "staff"] as const) {
    test(`${role}: bị từ chối, không có thẻ cấu hình, không PUT thành công`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ storageState: ACCOUNTS[role].file });
      const page = await context.newPage();
      const puts: number[] = [];
      page.on("response", (response) => {
        if (response.request().method() === "PUT" && /seasonal-themes/.test(response.url())) {
          puts.push(response.status());
        }
      });
      await page.goto("/admin/settings");
      await expect(page.getByRole("form", { name: "Noel" })).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 2, name: "Chủ đề theo mùa" })).toHaveCount(0);
      expect(puts.filter((status) => status === 200)).toEqual([]);
      await context.close();
    });
  }
});

import { expect, test, type Page } from "@playwright/test";
import {
  clsLog,
  clsSources,
  headerShifts,
  measureCls,
  openSeasonPage,
  settle,
} from "./season-support";
import { openAccountMenu } from "./support";

// Chữ logo "sports-facility / management" (components/brand/logo.tsx, ui-shell không sửa) đổi kích thước khi web font
// tải xong sau F5 (font swap, chập chờn tuỳ cache – CI run 49022915225). Có sẵn từ main, thuộc bugfix CLS header riêng;
// bỏ qua riêng chữ logo, mọi phần tử khác trong vùng header vẫn bị kiểm.
const BRAND_TEXT = /^span\.(truncate text-\[0\.6875rem\]|font-heading truncate text-\[1\.25rem\])/;

// ui-shell (desktop, project chromium): sidebar /admin thu gọn, nút Sáng / Tối sân mini, dropdown tài khoản,
// thanh tải chuyển trang, hiện dần khi cuộn. KHÔNG chạy cục bộ: chỉ chạy ở CI (build production).
// Dùng openSeasonPage(mode OFF) để không phụ thuộc ngày chạy (tháng 12 mùa Noel tự bật ở chế độ AUTO).
// Màn 375px: ui-shell.mobile.spec.ts.

const NO_SEASON = { mode: "OFF" as const };
const aside = (page: Page) => page.locator('[data-season-slot="sidebar"]');
const toggle = (page: Page) => page.getByRole("switch", { name: "Giao diện tối" });
/** Vùng nội dung bên phải sidebar (không dùng `main`: ở /admin nó gồm cả sidebar nên rộng đúng 1280px). */
const content = (page: Page) => page.locator('[data-season-slot="sidebar"] ~ .min-w-0');
/**
 * Các lần dịch bố cục do CHÍNH nút Sáng / Tối hoặc thanh tải gây ra. Tổng CLS của cả trang có nền 0,001 – 0,02
 * (header đổi chỗ khi biết đăng nhập, dữ liệu về; cùng lý do `expectNoNoelShift` trong season-support.ts) nên
 * không đòi tổng tuyệt đối 0: kiểm không có lần dịch nào mà nguồn là phần tử của ui-shell.
 */
const ownShifts = async (page: Page) =>
  (await clsLog(page))
    .split("\n")
    .filter((line) => /\btt-root|\btt-frame|\btp-|nav-progress/.test(line));
const sidebarWidth = async (page: Page) =>
  Math.round((await aside(page).boundingBox())?.width ?? 0);

test.describe("A. sidebar /admin thu gọn (TC-581..593)", () => {
  test("thu gọn 64px, nhớ qua tải lại, server render đúng, mở rộng lại, cookie đúng thuộc tính", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "admin" });
    try {
      await page.goto("/admin");
      await expect(aside(page)).toBeVisible();
      expect(await sidebarWidth(page)).toBe(240);
      const before = (await content(page).boundingBox())?.width ?? 0;

      await page.getByRole("button", { name: "Thu gọn menu" }).click();
      await expect.poll(() => sidebarWidth(page)).toBe(64);
      expect((await content(page).boundingBox())?.width ?? 0).toBeGreaterThan(before + 150);
      await expect(page.getByRole("link", { name: "Tổng quan" }).first()).toHaveAttribute(
        "aria-current",
        "page",
      );
      // 3 link chính sách ẩn khi thu gọn
      await expect(aside(page).getByRole("navigation", { name: "Chính sách" })).toHaveCount(0);

      // Cookie: Path=/admin, SameSite=Lax, không đặt ở /
      const cookie = (await context.cookies()).find((c) => c.name === "sfc-sidebar");
      expect(cookie?.value).toBe("collapsed");
      expect(cookie?.path).toBe("/admin");
      expect(cookie?.sameSite).toBe("Lax");

      // Server render đúng bề rộng ngay trong HTML (không chờ hydrate)
      const html = await (await page.request.get("/admin/bookings")).text();
      expect(html).toContain('data-collapsed=""');

      await page.goto("/admin/bookings");
      expect(await sidebarWidth(page)).toBe(64);
      await measureCls(page, async () => {
        await page.reload();
      });
      // Bề rộng đúng ngay từ HTML: sidebar không dịch chỗ, vùng nội dung (`min-w-0`) không đổi vị trí ngang / bề rộng
      expect((await clsLog(page)).split("\n").filter((l) => /aside|sidebar/.test(l))).toEqual([]);
      const horizontal = (await clsSources(page)).filter(
        (src) =>
          /min-w-0|aside/.test(src.name) && (src.prev.x !== src.cur.x || src.prev.w !== src.cur.w),
      );
      expect(horizontal, "nội dung / sidebar đổi vị trí ngang sau khi tải lại").toEqual([]);

      await page.getByRole("button", { name: "Mở rộng menu" }).click();
      await expect.poll(() => sidebarWidth(page)).toBe(240);
      await expect(aside(page).getByRole("navigation", { name: "Chính sách" })).toBeVisible();
      await page.reload();
      expect(await sidebarWidth(page)).toBe(240);
    } finally {
      await context.close();
    }
  });

  test("tooltip hiện khi rê chuột và khi focus bàn phím; Esc đóng; điều hướng giữ trạng thái", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "admin" });
    try {
      await page.goto("/admin");
      await page.getByRole("button", { name: "Thu gọn menu" }).click();
      await expect.poll(() => sidebarWidth(page)).toBe(64);
      const link = aside(page).getByRole("link", { name: "Đơn đặt sân" });
      await link.hover();
      await expect(page.getByRole("tooltip").first()).toContainText("Đơn đặt sân");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await aside(page).getByRole("link", { name: "Cụm sân" }).focus();
      await expect(page.getByRole("tooltip").first()).toContainText("Cụm sân");
      // chuyển trang trong /admin: vẫn thu gọn
      await link.click();
      await expect(page).toHaveURL(/\/admin\/bookings/);
      expect(await sidebarWidth(page)).toBe(64);
      // 1023px: không có nút thu gọn, có "Mở menu"
      await page.setViewportSize({ width: 1023, height: 800 });
      await expect(page.getByRole("button", { name: "Thu gọn menu" })).toBeHidden();
      await expect(page.getByRole("button", { name: "Mở menu" })).toBeVisible();
      await page.setViewportSize({ width: 1280, height: 800 });
      expect(await sidebarWidth(page)).toBe(64);
    } finally {
      await context.close();
    }
  });

  test("cookie ghi bị chặn: thu gọn trong phiên, tải lại về mở rộng", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "admin" });
    try {
      await page.addInitScript(() => {
        Object.defineProperty(document, "cookie", { get: () => "", set: () => undefined });
      });
      await page.goto("/admin");
      await page.getByRole("button", { name: "Thu gọn menu" }).click();
      await expect.poll(() => sidebarWidth(page)).toBe(64);
      await page.reload();
      expect(await sidebarWidth(page)).toBe(240);
    } finally {
      await context.close();
    }
  });

  for (const role of ["customer", "staff"] as const) {
    test(`${role} vào /admin: không có sidebar, không có nút thu gọn (kể cả cookie collapsed)`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role });
      try {
        await context.addCookies([
          { name: "sfc-sidebar", value: "collapsed", domain: "localhost", path: "/admin" },
        ]);
        await page.goto("/admin");
        await expect(aside(page)).toHaveCount(0);
        await expect(page.getByRole("button", { name: /menu$/ })).toHaveCount(0);
      } finally {
        await context.close();
      }
    });
  }

  test("Noel: cây thông sidebar thu 40×36 khi thu gọn, slot sidebar còn ở cả hai trạng thái", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      mode: "ON",
      scope: "SITE",
      role: "admin",
    });
    try {
      await page.goto("/admin");
      await expect(aside(page)).toHaveCount(1);
      await page.getByRole("button", { name: "Thu gọn menu" }).click();
      await expect.poll(() => sidebarWidth(page)).toBe(64);
      await expect(aside(page)).toHaveCount(1);
      const size = await aside(page).evaluate((el) => {
        const s = getComputedStyle(el, "::after");
        return [s.width, s.height];
      });
      expect(size).toEqual(["40px", "36px"]);
    } finally {
      await context.close();
    }
  });
});

test.describe("B. nút Sáng / Tối (TC-594..608)", () => {
  test("sân mini: bóng lăn trái → phải, đổi môn theo vòng, tải lại về bóng đá", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/login");
      const ball = page.locator(".tp-ball");
      const pill = page.locator(".tp-frame");
      await expect(pill).toBeVisible();
      await expect(page.locator(".tt-frame")).toBeHidden();
      const centerX = async (selector: string) => {
        const box = await page.locator(selector).boundingBox();
        return (box?.x ?? 0) + (box?.width ?? 0) / 2;
      };
      expect(await centerX(".tp-ball")).toBeLessThan(await centerX(".tp-frame"));
      await expect(ball).toHaveAttribute("data-sport", "football");

      await toggle(page).click();
      await expect(page.locator("html")).toHaveClass(/dark/);
      await expect
        .poll(async () => (await centerX(".tp-ball")) > (await centerX(".tp-frame")))
        .toBe(true);
      await expect(ball).toHaveAttribute("data-sport", "pickleball");
      await toggle(page).click();
      await expect(ball).toHaveAttribute("data-sport", "badminton");
      await toggle(page).click();
      await expect(ball).toHaveAttribute("data-sport", "football");

      // Thời lượng khai báo 500ms (QA-1)
      const duration = await ball.evaluate((el) => getComputedStyle(el).transitionDuration);
      expect(duration).toBe("0.5s");
      await page.reload();
      await expect(ball).toHaveAttribute("data-sport", "football");
    } finally {
      await context.close();
    }
  });

  test("bàn phím: Space và Enter đổi giao diện; vòng focus 2px", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/login");
      await toggle(page).focus();
      await page.keyboard.press("Space");
      await expect(page.locator("html")).toHaveClass(/dark/);
      await page.keyboard.press("Enter");
      await expect(page.locator("html")).not.toHaveClass(/dark/);
      await toggle(page).focus();
      expect(await toggle(page).evaluate((el) => getComputedStyle(el).outlineWidth)).toBe("2px");
    } finally {
      await context.close();
    }
  });

  test("tải lại ở Tối: bóng ở bên phải ngay khung đầu, không chạy transition, CLS 0", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, dark: true });
    try {
      await page.goto("/login");
      await measureCls(page, async () => {
        await page.reload({ waitUntil: "domcontentloaded" });
      });
      expect(await ownShifts(page)).toEqual([]);
      // Bỏ dịch ngang thuần: khung phải header đổi bề rộng khi ô UserNav (skeleton 112px) thành nút Đăng nhập / Đăng ký,
      // có sẵn từ main và không do ui-shell; kích thước / vị trí dọc của nút Sáng / Tối vẫn bị kiểm
      expect(
        await headerShifts(page, { ignoreHorizontalOnly: true, ignore: BRAND_TEXT }),
        "lần dịch dọc / đổi kích thước trong vùng header",
      ).toEqual([]);
      const transform = await page
        .locator(".tp-ball")
        .evaluate((el) => getComputedStyle(el).transform);
      expect(transform).not.toBe("none");
      expect(await page.locator(".tp-ball").evaluate((el) => el.getAnimations().length)).toBe(0);
    } finally {
      await context.close();
    }
  });

  test("giảm chuyển động: không có animation / transition đang chạy khi bấm", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, reducedMotion: true });
    try {
      await page.goto("/login");
      await toggle(page).click();
      await expect(page.locator("html")).toHaveClass(/dark/);
      expect(
        await page
          .locator(".tp-frame")
          .evaluate((el) => el.getAnimations({ subtree: true }).length),
      ).toBe(0);
    } finally {
      await context.close();
    }
  });

  test("kích thước không lớn hơn nút cũ: ≤ 88×37 vẽ, vùng bấm cao ≤ 44px, không cuộn ngang", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/login");
      const frame = await page.locator(".tp-frame").boundingBox();
      expect(frame?.width).toBeLessThanOrEqual(88.5);
      expect(frame?.height).toBeLessThanOrEqual(37.5);
      expect((await toggle(page).boundingBox())?.height).toBeLessThanOrEqual(44);
      expect((await page.locator("header").boundingBox())?.height).toBeLessThanOrEqual(57);
    } finally {
      await context.close();
    }
  });

  for (const scope of ["TOGGLE", "SITE", "SITE_FX"] as const) {
    test(`có mùa Noel (${scope}): giữ nguyên nút Noel cũ, không hiện sân mini`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { mode: "ON", scope });
      try {
        await page.goto("/login");
        await expect(page.locator("html")).toHaveAttribute("data-season", "noel");
        await expect(page.locator(".tt-frame")).toBeVisible();
        await expect(page.locator(".tp-frame")).toBeHidden();
        await expect(page.locator(".tt-noel").first()).toBeAttached();
        await expect(page.locator(".tt-thumb")).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }

  test("có mùa Noel: nút cũ đổi Sáng / Tối (thumb sang phải), chuyển cảnh khai báo 0,6 s / 0,75 s, mỗi lần bấm vẫn đổi môn của bóng ẩn (BR-05)", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { mode: "ON", scope: "SITE" });
    try {
      await page.goto("/login");
      const thumbX = async () => {
        const box = await page.locator(".tt-thumb").boundingBox();
        return (box?.x ?? 0) + (box?.width ?? 0) / 2;
      };
      const frameX = async () => {
        const box = await page.locator(".tt-frame").boundingBox();
        return (box?.x ?? 0) + (box?.width ?? 0) / 2;
      };
      expect(await thumbX()).toBeLessThan(await frameX());
      await toggle(page).click();
      await expect(page.locator("html")).toHaveClass(/dark/);
      await expect.poll(async () => (await thumbX()) > (await frameX())).toBe(true);
      expect(
        await page.locator(".tt-night").evaluate((el) => getComputedStyle(el).transitionDuration),
      ).toBe("0.6s");
      expect(
        await page.locator(".tt-thumb").evaluate((el) => getComputedStyle(el).transitionDuration),
      ).toBe("0.75s");
      // BR-05: trong mùa mỗi lần bấm vẫn đổi môn (bóng sân mini bị ẩn nên không thấy, nhưng trạng thái đổi:
      // bóng đá → bóng pickleball sau một lần bấm), để hết mùa / vào ngăn kéo thì môn vẫn nối tiếp vòng
      await expect(page.locator(".tp-frame")).toBeHidden();
      await expect(page.locator(".tp-ball")).toHaveAttribute("data-sport", "pickleball");
      // Tuyết chỉ chạy ở Tối
      expect(
        await page
          .locator(".tt-flake")
          .first()
          .evaluate((el) => getComputedStyle(el).animationPlayState),
      ).toBe("running");
    } finally {
      await context.close();
    }
  });

  test("có mùa Noel, tải lại ở Tối: thumb bên phải ngay khung đầu, CLS 0 (TC-601 ca Noel)", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      mode: "ON",
      scope: "SITE",
      dark: true,
    });
    try {
      await page.goto("/login");
      const cls = await measureCls(page, async () => {
        await page.reload({ waitUntil: "domcontentloaded" });
      });
      expect(cls).toBeLessThan(0.005);
      // Theo vùng: không có lần dịch nào trong header (nơi đặt nút) dù CLS tổng có nền nhiễu
      // Bỏ dịch ngang thuần: khung phải header đổi bề rộng khi ô UserNav (skeleton 112px) thành nút Đăng nhập / Đăng ký,
      // có sẵn từ main và không do ui-shell; kích thước / vị trí dọc của nút Sáng / Tối vẫn bị kiểm
      expect(
        await headerShifts(page, { ignoreHorizontalOnly: true, ignore: BRAND_TEXT }),
        "lần dịch dọc / đổi kích thước trong vùng header",
      ).toEqual([]);
      await expect(page.locator(".tt-frame")).toBeVisible();
      const night = await page.locator(".tt-night").evaluate((el) => getComputedStyle(el).opacity);
      expect(night).toBe("1");
    } finally {
      await context.close();
    }
  });

  test("TC-679: xem trước mùa Noel (sessionStorage) tải lại → nút cũ ngay; tắt xem trước → sân mini", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/login");
      await expect(page.locator(".tp-frame")).toBeVisible();
      await expect(page.locator(".tt-frame")).toBeHidden();

      await page.evaluate(() =>
        sessionStorage.setItem(
          "sfc-season-preview",
          JSON.stringify({ id: "noel", scope: "SITE_FX" }),
        ),
      );
      await page.reload({ waitUntil: "domcontentloaded" });
      // Khung hình đầu: data-season đã gắn trước lần vẽ, không cần chờ hydrate
      await expect(page.locator("html")).toHaveAttribute("data-season", "noel");
      const displays = await page.evaluate(() => ({
        old: getComputedStyle(document.querySelector(".tt-frame") as Element).display,
        mini: getComputedStyle(document.querySelector(".tp-frame") as Element).display,
      }));
      expect(displays).toEqual({ old: "block", mini: "none" });
      await expect(page.locator(".tt-frame")).toBeVisible();

      await page.evaluate(() => sessionStorage.removeItem("sfc-season-preview"));
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).not.toHaveAttribute("data-season", /.+/);
      await expect(page.locator(".tp-frame")).toBeVisible();
      await expect(page.locator(".tt-frame")).toBeHidden();
    } finally {
      await context.close();
    }
  });

  test("ngoài mùa: không có phần tử Noel nào hiện trong nút", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/login");
      const shown = await page
        .locator(".tt-root .tt-noel")
        .evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== "none").length);
      expect(shown).toBe(0);
    } finally {
      await context.close();
    }
  });
});

test.describe("C/D. dropdown tài khoản trên máy tính (TC-615, TC-628..634)", () => {
  test("1280px: dropdown (không phải dialog), mục ≥ 36px, Đăng xuất màu nguy hiểm, Esc trả focus", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "customer" });
    try {
      await page.goto("/");
      const trigger = page.locator('[data-season-slot="nav"] [aria-haspopup="menu"]').first();
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const item = page.getByRole("menuitem", { name: "Đơn của tôi" });
      // offsetHeight (không bị phép phóng 96% của hiệu ứng mở đang chạy làm lệch như boundingBox)
      expect(await item.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(
        36,
      );
      // Mở bằng bàn phím: Radix đưa focus vào mục đầu; chờ focus ổn định rồi mới bấm phím mũi tên
      // (bấm sớm làm focus nhảy thẳng sang mục 2 hoặc rơi khỏi menu – chập chờn ở CI run 49011776678).
      const items = page.getByRole("menuitem");
      await expect(items.first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(items.nth(1)).toBeFocused();
      const logout = page.getByRole("menuitem", { name: "Đăng xuất" });
      await expect(logout).toHaveAttribute("data-variant", "destructive");
      // Đã mở 150ms, đóng 100ms (khai báo)
      const duration = await page
        .getByRole("menu")
        .evaluate((el) => getComputedStyle(el).animationDuration);
      expect(["0.15s", "0.1s"]).toContain(duration);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(trigger).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test("640px vẫn là dropdown; giảm chuyển động: không animation khi mở", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      role: "customer",
      width: 640,
      height: 800,
      reducedMotion: true,
    });
    try {
      await page.goto("/");
      await openAccountMenu(page);
      await expect(page.getByRole("menu")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(
        await page.getByRole("menu").evaluate((el) => getComputedStyle(el).animationName),
      ).toBe("none");
    } finally {
      await context.close();
    }
  });
});

test.describe("E. thanh tải chuyển trang (TC-636..649)", () => {
  /** Ghi lại mọi giá trị data-phase của thanh để biết nó đã từng hiện hay chưa. */
  const recordPhases = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as { __phases: string[] };
      w.__phases = [];
      const bar = document.querySelector(".nav-progress-bar");
      if (!bar) return;
      // Ghi cả giá trị CŨ của từng lần đổi: pending → idle trong cùng một nhịp (trang từ cache) vẫn thấy "pending"
      new MutationObserver((records) => {
        for (const r of records) w.__phases.push(r.oldValue ?? "");
        w.__phases.push(bar.getAttribute("data-phase") ?? "");
      }).observe(bar, {
        attributes: true,
        attributeFilter: ["data-phase"],
        attributeOldValue: true,
      });
    });
  const phases = (page: Page) =>
    page.evaluate(() => (window as unknown as { __phases: string[] }).__phases);

  const delayRsc = (page: Page, ms: number) =>
    page.route(/\/venues(\?.*)?$/, async (route) => {
      if (route.request().headers()["rsc"]) await new Promise((r) => setTimeout(r, ms));
      await route.continue();
    });

  /** Chuyển trang mềm qua router của Next (cùng đường với <Link>, gọi onRouterTransitionStart). */
  const routerPush = (page: Page, url: string) =>
    page.evaluate((target) => {
      const router = (window as unknown as { next?: { router?: { push: (u: string) => void } } })
        .next?.router;
      if (!router) throw new Error("window.next.router không có");
      router.push(target);
    }, url);

  test("trễ 1s: thanh 3px hiện sau ~300ms, tới 100% rồi ẩn; focus không bị lấy", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/");
      await settle(page);
      await recordPhases(page);
      await delayRsc(page, 1000);
      await page
        .getByRole("link", { name: /Xem tất cả cụm sân|Tìm sân/ })
        .first()
        .click();
      const bar = page.locator('.nav-progress-bar[data-phase="visible"]');
      await expect(bar).toBeAttached({ timeout: 1500 });
      const box = await bar.boundingBox();
      expect(box?.y).toBe(0);
      expect(box?.height).toBe(3);
      await expect(page.getByRole("status").filter({ hasText: "Đang tải trang" })).toBeAttached();
      await expect(page).toHaveURL(/\/venues/, { timeout: 5000 });
      await expect(page.locator('.nav-progress-bar[data-phase="idle"]')).toBeAttached({
        timeout: 3000,
      });
      expect(await phases(page)).toContain("fading");
    } finally {
      await context.close();
    }
  });

  test("trễ 100ms: không bao giờ hiện thanh", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/");
      await settle(page);
      await recordPhases(page);
      await delayRsc(page, 100);
      await page
        .getByRole("link", { name: /Xem tất cả cụm sân|Tìm sân/ })
        .first()
        .click();
      await expect(page).toHaveURL(/\/venues/);
      await settle(page);
      expect(await phases(page)).not.toContain("visible");
    } finally {
      await context.close();
    }
  });

  test("RSC lỗi 500 khi chuyển trang: Next tải lại đầy đủ, trang đích dùng được, thanh về idle (TC-641 phần điều hướng)", async ({
    browser,
  }) => {
    // Yêu cầu RSC 500 làm Next bỏ chuyển trang mềm và tải cả tài liệu; tài liệu (không có header rsc) vẫn đi qua
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/");
      await settle(page);
      await page.route(/\/venues(\?.*)?$/, async (route) => {
        if (route.request().headers()["rsc"]) return route.fulfill({ status: 500, body: "x" });
        return route.continue();
      });
      await page
        .getByRole("link", { name: /Xem tất cả cụm sân|Tìm sân/ })
        .first()
        .click();
      await expect(page).toHaveURL(/\/venues/, { timeout: 10000 });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator('.nav-progress-bar[data-phase="idle"]')).toBeAttached({
        timeout: 16000,
      });
    } finally {
      await context.close();
    }
  });

  test("TC-641: API lỗi 500 ở /account/bookings: hiện lỗi tiếng Việt + nút Thử lại, thanh ẩn; Thử lại tải được", async ({
    browser,
  }) => {
    // error.tsx do lỗi render Server Component (API chết ở phía server) không giả lập được từ trình duyệt:
    // ghi "Hoãn" trong test-cases.md. Ở đây kiểm khối lỗi có nút Thử lại của chính trang (SectionError).
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "customer" });
    try {
      let fail = true;
      await page.route(/\/api\/me\/bookings\?/, async (route) => {
        if (fail)
          return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
        return route.continue();
      });
      await page.goto("/account/bookings");
      // SectionError hiện tiêu đề bằng <p> trong role="alert" (không phải heading)
      const alert = page.getByRole("alert").filter({ hasText: "Không tải được danh sách đơn" });
      await expect(alert).toBeVisible({ timeout: 15000 });
      await expect(alert.getByRole("button", { name: "Thử lại" })).toBeVisible();
      await expect(page.locator('.nav-progress-bar[data-phase="visible"]')).toHaveCount(0);
      await expect(page.locator('.nav-progress-ball[data-phase="visible"]')).toHaveCount(0);
      fail = false;
      await page.getByRole("button", { name: "Thử lại" }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: "Không tải được danh sách đơn" }),
      ).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("TC-640: vào /account/bookings khi API chậm: skeleton hiện như cũ, không bị thanh / bóng thay thế", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "customer" });
    try {
      await page.goto("/account");
      await settle(page);
      await page.route(/\/api\/me\/bookings\?/, async (route) => {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      });
      await openAccountMenu(page);
      await page.getByRole("menuitem", { name: "Đơn của tôi" }).click();
      await expect(page).toHaveURL(/\/account\/bookings/);
      const skeleton = page.getByRole("status").filter({ hasText: "Đang tải danh sách đơn" });
      await expect(skeleton).toBeVisible();
      // Theo TQ-3: URL đã đổi nên thanh kết thúc ngay, không hiện "visible" song song với skeleton
      await expect(page.locator('.nav-progress-bar[data-phase="visible"]')).toHaveCount(0);
      // Bóng chỉ ẩn bằng opacity (Playwright vẫn coi là "visible"): kiểm theo pha
      await expect(page.locator('.nav-progress-ball[data-phase="visible"]')).toHaveCount(0);
      await expect(skeleton).toBeHidden({ timeout: 10000 });
    } finally {
      await context.close();
    }
  });

  test("TC-643: bấm link bị redirect về đúng trang đang ở: thanh không kẹt (tự ẩn ≤ 15 s), trang vẫn dùng được", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, NO_SEASON);
    try {
      await page.goto("/login");
      await settle(page);
      await recordPhases(page);
      // /account chưa đăng nhập → 307 về /login: pathname không đổi nên NavProgress.done() không chạy
      await routerPush(page, "/account");
      await expect.poll(async () => (await phases(page)).includes("pending")).toBe(true);
      await expect(page.locator('.nav-progress-bar[data-phase="idle"]')).toBeAttached({
        timeout: 16000,
      });
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByLabel("Email")).toBeVisible();
      await page.getByLabel("Email").fill("a@b.c");
      await expect(page.getByLabel("Email")).toHaveValue("a@b.c");
    } finally {
      await context.close();
    }
  });

  test("TC-645: khu có RouteTransition khi trễ: focus vào h1 trang mới, thanh không lấy focus, trạng thái đọc đúng một lần", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: "admin" });
    try {
      await page.goto("/admin");
      await settle(page);
      await page.evaluate(() => {
        const w = window as unknown as { __status: string[] };
        w.__status = [];
        const el = document.querySelector('[role="status"].sr-only');
        if (!el) return;
        new MutationObserver(() => {
          const text = el.textContent ?? "";
          if (text) w.__status.push(text);
        }).observe(el, { childList: true, characterData: true, subtree: true });
      });
      await page.route(/\/admin\/bookings(\?.*)?$/, async (route) => {
        if (route.request().headers()["rsc"]) await new Promise((r) => setTimeout(r, 1200));
        await route.continue();
      });
      await aside(page).getByRole("link", { name: "Đơn đặt sân" }).click();
      await expect(page.locator('.nav-progress-bar[data-phase="visible"]')).toBeAttached({
        timeout: 2500,
      });
      // Thanh không lấy focus
      expect(
        await page.evaluate(() => !!document.activeElement?.closest(".nav-progress-bar")),
      ).toBe(false);
      await expect(page).toHaveURL(/\/admin\/bookings/, { timeout: 8000 });
      await expect(page.locator("main h1").first()).toBeFocused({ timeout: 8000 });
      expect(
        await page.evaluate(() => (window as unknown as { __status: string[] }).__status),
      ).toEqual(["Đang tải trang"]);
    } finally {
      await context.close();
    }
  });

  for (const area of [
    // /account có loading.tsx: URL đổi ngay nên thanh kết thúc trước khi hiện (TQ-3, QA-3), chỉ kiểm có lượt bắt đầu
    {
      role: "customer" as const,
      from: "/account/profile", // /account chuyển sang tab mặc định (account-tabs US-01)
      to: "/account/bookings",
      label: "/account",
      hasLoadingUi: true,
    },
    {
      role: "staff" as const,
      from: "/staff",
      to: "/staff/tasks",
      label: "/staff",
      hasLoadingUi: false,
    },
    {
      role: "admin" as const,
      from: "/admin",
      to: "/admin/bookings",
      label: "/admin",
      hasLoadingUi: false,
    },
  ]) {
    test(`TC-647: khu ${area.label}: chuyển trang chậm có thanh; Back / Forward có bắt đầu lượt; F5 không có thanh`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, role: area.role });
      try {
        await page.goto(area.from);
        await settle(page);
        await recordPhases(page);
        await page.route(
          new RegExp(`${area.to.replaceAll("/", "\\/")}(\\?.*)?$`),
          async (route) => {
            if (route.request().headers()["rsc"]) await new Promise((r) => setTimeout(r, 900));
            await route.continue();
          },
        );
        await routerPush(page, area.to);
        if (area.hasLoadingUi) {
          await expect.poll(async () => (await phases(page)).includes("pending")).toBe(true);
        } else {
          await expect(page.locator('.nav-progress-bar[data-phase="visible"]')).toBeAttached({
            timeout: 2500,
          });
        }
        await expect(page).toHaveURL(new RegExp(area.to));
        await expect(page.locator('.nav-progress-bar[data-phase="idle"]')).toBeAttached({
          timeout: 5000,
        });

        // Back / Forward: lượt chuyển trang vẫn đi qua bộ theo dõi (có thể từ cache nên không đòi "visible")
        await page.evaluate(() => ((window as unknown as { __phases: string[] }).__phases = []));
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`${area.from}$`));
        await expect.poll(async () => (await phases(page)).includes("pending")).toBe(true);
        await page.evaluate(() => ((window as unknown as { __phases: string[] }).__phases = []));
        await page.goForward();
        await expect(page).toHaveURL(new RegExp(area.to));
        await expect.poll(async () => (await phases(page)).includes("pending")).toBe(true);

        // F5: tải lại cả tài liệu, thanh luôn ở idle (đã có skeleton / loading.tsx của khu)
        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(page.locator('.nav-progress-bar[data-phase="idle"]')).toBeAttached();
        await recordPhases(page);
        await settle(page);
        expect(await phases(page)).not.toContain("visible");
      } finally {
        await context.close();
      }
    });
  }

  test("chưa đăng nhập mở /account vẫn redirect 307 về /login (không có app/loading.tsx)", async ({
    playwright,
    baseURL,
  }) => {
    const api = await playwright.request.newContext({ baseURL });
    try {
      const res = await api.get("/account", { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toContain("/login");
    } finally {
      await api.dispose();
    }
  });

  test("giảm chuyển động: thanh hiện tĩnh scaleX(1), bóng tải không quay", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, reducedMotion: true });
    try {
      await page.goto("/");
      await settle(page);
      await delayRsc(page, 1500);
      await page
        .getByRole("link", { name: /Xem tất cả cụm sân|Tìm sân/ })
        .first()
        .click();
      const bar = page.locator('.nav-progress-bar[data-phase="visible"]');
      await expect(bar).toBeAttached({ timeout: 2000 });
      expect(await bar.evaluate((el) => getComputedStyle(el).transform)).toBe(
        "matrix(1, 0, 0, 1, 0, 0)",
      );
      expect(
        await page
          .locator(".nav-progress-ball")
          .evaluate((el) => getComputedStyle(el).animationName),
      ).toBe("none");
    } finally {
      await context.close();
    }
  });
});

test.describe("F. hiện dần khi cuộn (TC-653..664)", () => {
  test("/venues: thẻ dưới màn hình hiện dần khi cuộn tới; thẻ đầu và h1 không gắn data-reveal", async ({
    browser,
  }) => {
    // Khung nhìn thấp (400px) để chắc chắn có thẻ nằm dưới màn hình
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      width: 375,
      height: 420,
    });
    try {
      await page.goto("/venues");
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).not.toHaveAttribute("data-reveal", /.*/);
      await expect(page.locator("[data-reveal]").first()).toBeAttached();
      const pending = page.locator('[data-reveal-state="pending"]');
      await expect.poll(() => pending.count()).toBeGreaterThan(0);
      // Đánh dấu đúng khối đã chọn: `pending.last()` tự tìm lại mỗi lần và sẽ trỏ sang khối pending khác khi khối này hiện ra
      await pending.last().evaluate((el) => el.setAttribute("data-test-target", ""));
      const target = page.locator("[data-test-target]");
      expect(await target.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
      await target.scrollIntoViewIfNeeded();
      await expect(target).toHaveAttribute("data-reveal-state", /shown|done/);
      await expect.poll(() => target.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    } finally {
      await context.close();
    }
  });

  test("hiện dần chỉ đổi opacity / translate: CLS khi cuộn /venues bằng với khi giảm chuyển động (cùng thao tác)", async ({
    browser,
  }) => {
    // Hai lượt làm Y HỆT nhau (tải /venues rồi cuộn xuống 4000px); chỉ khác prefers-reduced-motion
    const scrollCls = async (reducedMotion: boolean) => {
      const { page, context } = await openSeasonPage(browser, {
        ...NO_SEASON,
        width: 375,
        height: 420,
        reducedMotion,
      });
      try {
        await page.goto("/venues");
        await settle(page);
        return await measureCls(page, async () => {
          await page.mouse.wheel(0, 4000);
        });
      } finally {
        await context.close();
      }
    };
    const withReveal = await scrollCls(false);
    const baseline = await scrollCls(true);
    expect(withReveal - baseline).toBeLessThan(0.002);
  });

  test("TC-653: khai báo hiện dần: mờ + trồi 16px, 400 ms, thẻ cùng lô lệch 60 ms, cuộn lên xuống không chạy lại", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      width: 375,
      height: 420,
    });
    try {
      for (const path of ["/venues", "/"]) {
        await page.goto(path);
        const pending = page.locator('[data-reveal-state="pending"]');
        await expect.poll(() => pending.count(), path).toBeGreaterThan(0);
        // khi còn ẩn: mờ 0 và trồi 16px (thuộc tính translate riêng, không đụng transform)
        const hidden = await pending.last().evaluate((el) => {
          const c = getComputedStyle(el);
          return { opacity: c.opacity, translate: c.translate, transform: c.transform };
        });
        expect(hidden, path).toEqual({ opacity: "0", translate: "0px 16px", transform: "none" });
        // ghi lại khai báo ngay lúc mỗi khối chuyển sang "shown" (trước khi transitionend đưa về "done")
        await page.evaluate(() => {
          const w = window as unknown as {
            __shown: { duration: string; props: string; delay: string }[];
          };
          w.__shown = [];
          new MutationObserver((records) => {
            for (const r of records) {
              const el = r.target;
              if (el instanceof HTMLElement && el.getAttribute("data-reveal-state") === "shown") {
                const c = getComputedStyle(el);
                w.__shown.push({
                  duration: c.transitionDuration,
                  props: c.transitionProperty,
                  delay: el.style.getPropertyValue("--reveal-delay"),
                });
              }
            }
          }).observe(document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ["data-reveal-state"],
          });
        });
        // Khung nhìn đột ngột cao: mọi khối pending cắt khung cùng lúc = một lô (cuộn nhảy sẽ bỏ qua khối ở giữa)
        await page.setViewportSize({ width: 375, height: 4000 });
        await expect
          .poll(() => page.locator('[data-reveal-state="pending"]').count(), { timeout: 5000 })
          .toBe(0);
        const shown = await page.evaluate(
          () =>
            (window as unknown as { __shown: { duration: string; props: string; delay: string }[] })
              .__shown,
        );
        expect(shown.length, path).toBeGreaterThan(0);
        for (const item of shown) {
          expect(item.props, path).toBe("opacity, translate");
          expect(item.duration, path).toBe("0.4s, 0.4s");
        }
        if (path === "/venues") {
          // thẻ trong cùng một lô lệch nhau 60 ms (bậc 0, 60, 120...)
          expect(shown.length).toBeGreaterThanOrEqual(2);
          const delays = shown.map((x) => Number.parseInt(x.delay, 10)).sort((a, b) => a - b);
          expect(delays[0]).toBe(0);
          expect(delays).toContain(60);
        }
        // cuộn lên rồi xuống: không có khối nào quay lại pending
        await page.setViewportSize({ width: 375, height: 420 });
        await page.mouse.wheel(0, -6000);
        await page.mouse.wheel(0, 6000);
        await settle(page);
        await expect(page.locator('[data-reveal-state="pending"]')).toHaveCount(0);
      }
    } finally {
      await context.close();
    }
  });

  test("TC-662: thẻ mới thêm vào danh sách (MutationObserver): dưới màn hình hiện dần, trên màn hình hiện ngay", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      width: 375,
      height: 420,
    });
    try {
      await page.goto("/venues");
      const first = page.locator('[data-season-slot="venue-card"]').first();
      await expect(first).toBeVisible();
      await settle(page);
      // Mô phỏng thẻ mới của trang kết quả khác: nhân bản thẻ, bỏ trạng thái cũ, thêm vào danh sách
      await page.evaluate(() => {
        // thẻ đầu là thẻ ưu tiên (không gắn data-reveal): lấy thẻ có data-reveal
        const card = document.querySelector('[data-season-slot="venue-card"][data-reveal]');
        const item = card?.closest("li");
        const list = item?.parentElement;
        if (!item || !list) throw new Error("không có danh sách thẻ");
        const make = (marker: string, below: boolean) => {
          const li = item.cloneNode(true) as HTMLElement;
          li.querySelector("[data-reveal]")?.removeAttribute("data-reveal-state");
          li.querySelector("[data-reveal]")?.setAttribute("data-test-new", marker);
          if (below) li.style.marginTop = "2000px";
          return li;
        };
        list.append(make("below", true));
        list.prepend(make("above", false));
      });
      const below = page.locator('[data-test-new="below"]');
      const above = page.locator('[data-test-new="above"]');
      await expect(below).toHaveAttribute("data-reveal-state", "pending");
      expect(await below.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
      await expect(above).toHaveAttribute("data-reveal-state", "done");
      expect(await above.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      await below.scrollIntoViewIfNeeded();
      await expect(below).toHaveAttribute("data-reveal-state", /shown|done/);
      await expect.poll(() => below.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    } finally {
      await context.close();
    }
  });

  test("TC-664: mùa Noel: mũ Santa và hiện dần cùng lúc, mũ / vòng focus đúng vị trí, lưới không đổi khoảng cách", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      mode: "ON",
      scope: "SITE",
      width: 375,
      height: 420,
    });
    try {
      for (const path of ["/venues", "/"]) {
        await page.goto(path);
        const pending = page.locator(
          '[data-reveal-state="pending"][data-season-slot="venue-card"]',
        );
        await expect.poll(() => pending.count(), path).toBeGreaterThan(0);
        await pending.last().evaluate((el) => el.setAttribute("data-test-target", ""));
        const card = page.locator("[data-test-target]");
        const grid = page.locator('[data-season-slot="venue-grid"]').first();
        const gridBefore = await grid.evaluate((el) => {
          const c = getComputedStyle(el);
          return { paddingTop: c.paddingTop, rowGap: c.rowGap };
        });
        const hat = async () =>
          card.evaluate((el) => {
            const c = getComputedStyle(el, "::before");
            return {
              content: c.content,
              top: c.top,
              left: c.left,
              width: c.width,
              transform: c.transform,
            };
          });
        const hatPending = await hat();
        expect(hatPending.content, path).not.toBe("none");
        // Mũ là con của thẻ nên mờ cùng thẻ khi còn ẩn
        expect(await card.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
        await card.scrollIntoViewIfNeeded();
        await expect.poll(() => card.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
        // Sau khi hiện: mũ vẫn đúng chỗ, cùng transform xoay -17° (không bị translate của hiện dần đè)
        expect(await hat(), path).toEqual(hatPending);
        // hover: mũ nhấc lên 2px (transform đổi so với lúc đầu)
        await card.hover();
        await expect.poll(() => hat().then((h) => h.transform)).not.toBe(hatPending.transform);
        // bàn phím: vòng focus ::after vẽ đè lên mũ
        await card.getByRole("link").first().focus();
        expect(await card.evaluate((el) => getComputedStyle(el, "::after").content), path).not.toBe(
          "none",
        );
        expect(
          await grid.evaluate((el) => {
            const c = getComputedStyle(el);
            return { paddingTop: c.paddingTop, rowGap: c.rowGap };
          }),
        ).toEqual(gridBefore);
      }
    } finally {
      await context.close();
    }
  });

  test("bàn phím Tab tới thẻ cuối: hiện ngay (focusin)", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      width: 375,
      height: 420,
    });
    try {
      await page.goto("/venues");
      const links = page.locator("[data-reveal] a");
      await expect.poll(() => links.count()).toBeGreaterThanOrEqual(2);
      await expect(page.locator('[data-reveal-state="pending"]').last()).toBeAttached();
      await links.last().focus();
      const block = page.locator("[data-reveal]").last();
      await expect(block).toHaveAttribute("data-reveal-state", "done");
      expect(await block.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    } finally {
      await context.close();
    }
  });

  test("giảm chuyển động: không có khối pending", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      reducedMotion: true,
      height: 500,
    });
    try {
      await page.goto("/venues");
      await settle(page);
      await expect(page.locator('[data-reveal-state="pending"]')).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("tắt JavaScript: mọi khối opacity 1 và HTML vẫn đủ nội dung", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      for (const path of ["/", "/venues"]) {
        await page.goto(path);
        const blocks = page.locator("[data-reveal]");
        const n = await blocks.count();
        for (let i = 0; i < n; i++) {
          expect(await blocks.nth(i).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
        }
        await expect(page.locator("[data-reveal-state]")).toHaveCount(0);
      }
    } finally {
      await context.close();
    }
  });

  test("TC-657 SEO: HTML server của trang chi tiết không có trạng thái hiện dần; title, description, Open Graph, JSON-LD không đổi sau hydrate; một h1", async ({
    browser,
    request,
  }) => {
    const slug = "/venues/nha-thi-dau-binh-minh";
    const html = await (await request.get(slug)).text();
    expect(html).not.toContain("data-reveal-state");
    expect(html).toContain("application/ld+json");
    expect(html.match(/<h1[\s>]/g)?.length).toBe(1);
    const meta = (source: string, key: string) =>
      new RegExp(`<meta[^>]+(?:name|property)="${key}"[^>]+content="([^"]*)"`).exec(source)?.[1] ??
      new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:name|property)="${key}"`).exec(source)?.[1];
    const keys = ["description", "og:title", "og:description", "og:image"];
    const fromHtml: Record<string, string | undefined> = {
      title: /<title[^>]*>([^<]*)<\/title>/.exec(html)?.[1],
      ...Object.fromEntries(keys.map((k) => [k, meta(html, k)])),
    };
    expect(fromHtml.title, "title").toBeTruthy();
    for (const k of keys) expect(fromHtml[k], k).toBeTruthy();
    // Sau khi hydrate và cuộn hết trang (RevealObserver đã chạy), phần đầu trang vẫn y nguyên
    const { page, context } = await openSeasonPage(browser, {
      ...NO_SEASON,
      width: 375,
      height: 420,
    });
    try {
      await page.goto(slug);
      await page.mouse.wheel(0, 6000);
      await settle(page);
      const live = await page.evaluate((metaKeys) => {
        const content = (k: string) =>
          document
            .querySelector(`meta[name="${k}"], meta[property="${k}"]`)
            ?.getAttribute("content");
        const values: Record<string, string | null | undefined> = {
          title: document.title,
          ...Object.fromEntries(metaKeys.map((k) => [k, content(k)])),
        };
        return {
          values,
          ld: document.querySelector('script[type="application/ld+json"]')?.textContent ?? "",
          h1: document.querySelectorAll("h1").length,
        };
      }, keys);
      const decode = (v: string | undefined) =>
        (v ?? "").replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
      for (const k of ["title", ...keys]) expect(live.values[k], k).toBe(decode(fromHtml[k]));
      expect(live.h1).toBe(1);
      const ld = JSON.parse(live.ld) as Record<string, unknown>;
      expect(ld.name).toBeTruthy();
      expect(ld.address).toBeTruthy();
    } finally {
      await context.close();
    }
  });

  test("CLS = 0 khi tải trang công khai ở Sáng và Tối", async ({ browser }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, dark });
      try {
        for (const path of ["/", "/venues", "/login"]) {
          await page.goto(path);
          const cls = await measureCls(page, async () => {
            await page.reload();
          });
          expect(cls, `${path} ${dark ? "Tối" : "Sáng"}`).toBeLessThan(0.005);
        }
      } finally {
        await context.close();
      }
    }
  });
});

test("không cuộn ngang ở 640 / 1024 / 1280px", async ({ browser }) => {
  for (const width of [640, 1024, 1280]) {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, width, role: "admin" });
    try {
      for (const path of ["/", "/venues", "/admin"]) {
        await page.goto(path);
        await settle(page);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
          `${path} ${width}px`,
        ).toBe(true);
      }
    } finally {
      await context.close();
    }
  }
});

import { expect, test, type Page } from "@playwright/test";
import { clsLog, measureCls, openSeasonPage, settle } from "./season-support";
import { openAccountMenu } from "./support";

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
      // Bề rộng đúng ngay từ HTML: sidebar và nội dung không dịch chỗ sau khi tải lại
      expect((await clsLog(page)).split("\n").filter((l) => /aside|sidebar/.test(l))).toEqual([]);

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

  test("có mùa Noel: nút cũ đổi Sáng / Tối (thumb sang phải), chuyển cảnh khai báo 0,6 s / 0,75 s, đổi môn không xảy ra", async ({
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
      // Trong mùa nút Noel cũ không đổi môn bóng (bóng sân mini bị ẩn)
      await expect(page.locator(".tp-frame")).toBeHidden();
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
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("menuitem").first()).toBeFocused();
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
      new MutationObserver(() => w.__phases.push(bar.getAttribute("data-phase") ?? "")).observe(
        bar,
        {
          attributes: true,
          attributeFilter: ["data-phase"],
        },
      );
    });
  const phases = (page: Page) =>
    page.evaluate(() => (window as unknown as { __phases: string[] }).__phases);

  const delayRsc = (page: Page, ms: number) =>
    page.route(/\/venues(\?.*)?$/, async (route) => {
      if (route.request().headers()["rsc"]) await new Promise((r) => setTimeout(r, ms));
      await route.continue();
    });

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

  test("RSC lỗi 500: có error.tsx với nút thử lại, thanh ẩn", async ({ browser }) => {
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
      // Next chuyển sang tải trang đầy đủ hoặc hiện error.tsx: thanh phải về idle trong hạn 15 giây
      await expect(page.locator('.nav-progress-bar[data-phase="idle"]')).toBeAttached({
        timeout: 16000,
      });
    } finally {
      await context.close();
    }
  });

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
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, height: 600 });
    try {
      await page.goto("/venues");
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).not.toHaveAttribute("data-reveal", /.*/);
      await expect(page.locator("[data-reveal]").first()).toBeAttached();
      const pending = page.locator('[data-reveal-state="pending"]');
      if ((await pending.count()) > 0) {
        const target = pending.last();
        expect(await target.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
        await target.scrollIntoViewIfNeeded();
        await expect(target).toHaveAttribute("data-reveal-state", /shown|done/);
        await expect.poll(() => target.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      }
      // Hiện dần chỉ đổi opacity / translate: so với cùng thao tác khi giảm chuyển động (không hiện dần)
      const withReveal = await measureCls(page, async () => {
        await page.mouse.wheel(0, 4000);
      });
      const base = await openSeasonPage(browser, {
        ...NO_SEASON,
        height: 600,
        reducedMotion: true,
      });
      try {
        await base.page.goto("/venues");
        const baseline = await measureCls(base.page, async () => {
          await base.page.mouse.wheel(0, 4000);
        });
        expect(withReveal - baseline).toBeLessThan(0.002);
      } finally {
        await base.context.close();
      }
    } finally {
      await context.close();
    }
  });

  test("bàn phím Tab tới thẻ cuối: hiện ngay (focusin)", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...NO_SEASON, height: 500 });
    try {
      await page.goto("/venues");
      const links = page.locator("[data-reveal] a");
      const count = await links.count();
      test.skip(count < 2, "không đủ thẻ để thử");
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

  test("SEO: HTML server của trang chi tiết không có trạng thái hiện dần, một h1, JSON-LD còn", async ({
    request,
  }) => {
    const html = await (await request.get("/venues/nha-thi-dau-binh-minh")).text();
    expect(html).not.toContain("data-reveal-state");
    expect(html).toContain("application/ld+json");
    expect(html.match(/<h1[\s>]/g)?.length).toBe(1);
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

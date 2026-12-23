import { expect, test, type Page } from "@playwright/test";
import { clsLog, headerShifts, measureCls, openSeasonPage, settle } from "./season-support";
import { accountMenuTrigger } from "./support";

// ui-shell trên điện thoại 375px (project "mobile"; tên tệp khớp /mobile\.spec\.ts/): ngăn kéo tài khoản,
// nút Sáng / Tối ở header, không cuộn ngang. KHÔNG chạy cục bộ: chỉ chạy ở CI.
// openSeasonPage(mode OFF) cho nút sân mini ổn định; chạm bằng touch như Pixel 5 (hasTouch của project).

const OPTS = { mode: "OFF" as const, width: 375, height: 667 };
const drawer = (page: Page) => page.getByRole("dialog", { name: "Tài khoản" });
const switches = (page: Page) => page.getByRole("switch", { name: "Giao diện tối" });
const noScrollX = () =>
  document.documentElement.scrollWidth <= document.documentElement.clientWidth;

test.describe("ngăn kéo tài khoản (TC-609..625)", () => {
  test("mở từ cạnh phải rộng ~319px, có lớp phủ; Tab chỉ vòng trong; trang nền không cuộn", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      await page.goto("/");
      const trigger = accountMenuTrigger(page);
      await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
      await trigger.click();
      await expect(drawer(page)).toBeVisible();
      await expect(drawer(page)).toHaveAttribute("aria-modal", "true");
      // Đợi hết hiệu ứng trượt (250ms) rồi mới đo: boundingBox lúc đang trượt có mép phải > 375
      await expect
        .poll(async () => {
          const b = await drawer(page).boundingBox();
          return Math.round((b?.x ?? 0) + (b?.width ?? 0));
        })
        .toBe(375);
      expect(Math.round((await drawer(page).boundingBox())?.width ?? 0)).toBe(319);
      await expect(page.locator('[data-slot="sheet-overlay"]')).toBeVisible();
      // Thời lượng khai báo 250ms (QA-1)
      expect(await drawer(page).evaluate((el) => getComputedStyle(el).animationDuration)).toMatch(
        /0\.(25|2)s/,
      );
      for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(
        true,
      );
      await page.keyboard.press("Shift+Tab");
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(
        true,
      );
      expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe("hidden");
    } finally {
      await context.close();
    }
  });

  test("đóng bằng Esc, lớp phủ, nút X; mỗi lần trả focus về nút tài khoản", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      await page.goto("/");
      const trigger = accountMenuTrigger(page);
      await trigger.click();
      await page.keyboard.press("Escape");
      await expect(drawer(page)).toHaveCount(0);
      await expect(trigger).toBeFocused();

      await trigger.click();
      await page.mouse.click(10, 300);
      await expect(drawer(page)).toHaveCount(0);
      await expect(trigger).toBeFocused();

      await trigger.click();
      await drawer(page).getByRole("button", { name: "Đóng" }).click();
      await expect(drawer(page)).toHaveCount(0);
      await expect(trigger).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test("chọn link: chuyển trang, ngăn kéo đóng, focus vào h1 trang mới", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      // Bắt đầu trong khu /account (RouteTransition chỉ focus h1 khi đổi mục, không phải lần tải đầu của khu)
      await page.goto("/account");
      await expect(page.locator("main h1")).toBeVisible();
      await accountMenuTrigger(page).click();
      await drawer(page).getByRole("link", { name: "Đơn của tôi" }).click();
      await expect(page).toHaveURL(/\/account\/bookings/);
      await expect(drawer(page)).toHaveCount(0);
      await expect(page.locator("main h1")).toBeFocused();
    } finally {
      await context.close();
    }
  });

  test("TC-614 (bắt đầu từ /): chọn link trong ngăn kéo: focus không kẹt ở phần tử đã bị gỡ", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      await page.goto("/");
      await accountMenuTrigger(page).click();
      await drawer(page).getByRole("link", { name: "Đơn của tôi" }).click();
      await expect(page).toHaveURL(/\/account\/bookings/);
      await expect(drawer(page)).toHaveCount(0);
      // Khu /account vừa vào lần đầu nên không bắt buộc focus h1, nhưng không được kẹt ở phần tử đã gỡ
      await expect
        .poll(() =>
          page.evaluate(() => {
            const el = document.activeElement;
            return el === document.body || (el !== null && el.isConnected && el.tagName === "H1");
          }),
        )
        .toBe(true);
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(
        false,
      );
    } finally {
      await context.close();
    }
  });

  test("header đã đăng nhập: không có switch; trong ngăn kéo có đúng một switch; ≥ 640px switch về header", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      await page.goto("/");
      await expect(accountMenuTrigger(page)).toBeVisible();
      await expect(switches(page)).toHaveCount(0);
      const logo = await page.locator('header a[href="/"]').first().boundingBox();
      const triggerBox = await accountMenuTrigger(page).boundingBox();
      await accountMenuTrigger(page).click();
      await expect(drawer(page).getByRole("switch", { name: "Giao diện tối" })).toHaveCount(1);
      await drawer(page).getByRole("switch", { name: "Giao diện tối" }).click();
      await expect(page.locator("html")).toHaveClass(/dark/);
      await page.keyboard.press("Escape");
      // logo và nút tài khoản không xê dịch khi mở / đóng
      expect(await page.locator('header a[href="/"]').first().boundingBox()).toEqual(logo);
      expect(await accountMenuTrigger(page).boundingBox()).toEqual(triggerBox);

      await page.setViewportSize({ width: 640, height: 667 });
      await expect(switches(page)).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

  test("đổi viewport 375 → 800 khi đang mở: đóng, không kẹt lớp phủ, cuộn và bấm được", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      await page.goto("/");
      await accountMenuTrigger(page).click();
      await expect(drawer(page)).toBeVisible();
      await page.setViewportSize({ width: 800, height: 667 });
      await expect(drawer(page)).toHaveCount(0);
      await expect(page.locator('[data-slot="sheet-overlay"]')).toHaveCount(0);
      expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe(
        "none",
      );
      await accountMenuTrigger(page).click();
      await expect(page.getByRole("menu")).toBeVisible();
      // 800 → 375 khi dropdown đang mở
      await page.setViewportSize({ width: 375, height: 667 });
      await expect(page.getByRole("menu")).toHaveCount(0);
      expect(await page.evaluate(() => getComputedStyle(document.body).pointerEvents)).not.toBe(
        "none",
      );
    } finally {
      await context.close();
    }
  });

  test("đăng xuất thành công: về /login, /account không còn dữ liệu", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...OPTS,
      role: "customer",
      ownSession: true,
    });
    try {
      await page.goto("/");
      await accountMenuTrigger(page).click();
      await drawer(page).getByRole("button", { name: "Đăng xuất" }).click();
      await expect(page).toHaveURL(/\/login/);
      // Kiểm bằng page.request (không qua page.route của openSeasonPage vốn theo redirect nên URL vẫn là /account)
      const res = await page.request.get("/account", { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toContain("/login");
    } finally {
      await context.close();
    }
  });

  test("mất mạng: đăng xuất không đóng ngăn kéo", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...OPTS,
      role: "customer",
      ownSession: true,
    });
    try {
      await page.goto("/");
      await accountMenuTrigger(page).click();
      await context.setOffline(true);
      await drawer(page)
        .getByRole("button", { name: /Đăng xuất|Đang đăng xuất/ })
        .click();
      await expect(drawer(page)).toBeVisible();
      await context.setOffline(false);
    } finally {
      await context.close();
    }
  });

  test("vùng bấm ≥ 44px và các nút icon có tên tiếng Việt", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "customer" });
    try {
      await page.goto("/");
      expect((await accountMenuTrigger(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await accountMenuTrigger(page).click();
      for (const target of [
        drawer(page).getByRole("button", { name: "Đóng" }),
        drawer(page).getByRole("button", { name: "Đăng xuất" }),
        drawer(page).getByRole("link", { name: "Hồ sơ" }),
      ]) {
        const box = await target.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(43.5);
        expect(box?.width).toBeGreaterThanOrEqual(43.5);
      }
      expect(await page.evaluate(noScrollX)).toBe(true);
    } finally {
      await context.close();
    }
  });

  test("giảm chuyển động: ngăn kéo không có animation trượt", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...OPTS,
      role: "customer",
      reducedMotion: true,
    });
    try {
      await page.goto("/");
      await accountMenuTrigger(page).click();
      await expect(drawer(page)).toBeVisible();
      expect(await drawer(page).evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    } finally {
      await context.close();
    }
  });

  test("Quản lý: ngăn kéo tài khoản (phải) và ngăn kéo menu quản trị (trái) không mở cùng lúc", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...OPTS, role: "admin" });
    try {
      await page.goto("/admin");
      await accountMenuTrigger(page).click();
      await expect(drawer(page)).toBeVisible();
      // phần ngoài ngăn kéo bị inert / aria-hidden: nút "Mở menu" không bấm được
      await expect(page.getByRole("button", { name: "Mở menu" })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Mở menu" }).click();
      await expect(page.getByRole("dialog", { name: "Quản trị" })).toBeVisible();
      // Ngăn kéo menu quản trị ở cạnh TRÁI (đợi hết hiệu ứng trượt rồi mới đo)
      await expect(page.getByRole("dialog", { name: "Quản trị" })).toHaveAttribute(
        "data-side",
        "left",
      );
      await expect
        .poll(async () =>
          Math.round((await page.getByRole("dialog", { name: "Quản trị" }).boundingBox())?.x ?? -1),
        )
        .toBe(0);
      await page.keyboard.press("Escape");
      expect(await page.evaluate(noScrollX)).toBe(true);
    } finally {
      await context.close();
    }
  });
});

test.describe("khách chưa đăng nhập (TC-620)", () => {
  test("header có Đăng nhập, Đăng ký và nút Sáng / Tối; không có ngăn kéo; không cuộn ngang", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, OPTS);
    try {
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Đăng ký" })).toBeVisible();
      await expect(switches(page)).toHaveCount(1);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const frame = await page.locator(".tp-frame").boundingBox();
      expect(frame?.width).toBeLessThanOrEqual(56.5);
      expect(frame?.height).toBeLessThanOrEqual(24.5);
      expect(await page.evaluate(noScrollX)).toBe(true);
    } finally {
      await context.close();
    }
  });
});

test.describe("CLS và cuộn ngang ở 375px (TC-658, TC-666, TC-676)", () => {
  test("trang công khai: CLS ~0 khi cuộn hết trang, không cuộn ngang", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, OPTS);
    try {
      for (const path of ["/", "/venues", "/venues/nha-thi-dau-binh-minh"]) {
        await page.goto(path);
        const cls = await measureCls(page, async () => {
          await page.mouse.wheel(0, 5000);
        });
        expect(cls, path).toBeLessThan(0.005);
        expect(await page.evaluate(noScrollX), `${path} cuộn ngang`).toBe(true);
      }
    } finally {
      await context.close();
    }
  });

  for (const role of ["customer", "staff", "admin"] as const) {
    test(`${role} đã đăng nhập: header không xê dịch, không cuộn ngang`, async ({ browser }) => {
      const { page, context } = await openSeasonPage(browser, { ...OPTS, role });
      try {
        const path =
          role === "customer" ? "/account/profile" : role === "staff" ? "/staff" : "/admin";
        await page.goto(path);
        await measureCls(page, async () => {
          await page.reload();
        });
        await settle(page);
        // Tổng CLS của trang có dữ liệu (lịch nhân viên...) có nền dao động nên không đòi tổng 0; kiểm theo VÙNG:
        // header (logo, ô Tìm nhanh, nút tài khoản, chỗ giữ của nút Sáng / Tối) không có lần dịch nào,
        // và không có lần dịch nào do phần tử của ui-shell
        expect(await headerShifts(page), `${path}: lần dịch trong vùng header`).toEqual([]);
        const own = (await clsLog(page))
          .split("\n")
          .filter((line) => /\btt-root|\btt-frame|\btp-|nav-progress/.test(line));
        expect(own, path).toEqual([]);
        expect(await page.evaluate(noScrollX), path).toBe(true);
      } finally {
        await context.close();
      }
    });
  }
});

test.describe("logo ở header 375px", () => {
  const logoLink = (page: Page) => page.locator('header a[href="/"]').first();
  // Chữ logo hiện ra (không phải sr-only) thì không được bị cắt; không cuộn ngang
  const visibleTextClipped = (page: Page) =>
    logoLink(page)
      .evaluate((a) =>
        [...a.querySelectorAll("span")]
          .filter((s) => s.children.length === 0 && s.textContent && s.clientWidth > 2)
          .filter((s) => s.scrollWidth > s.clientWidth),
      )
      .then((list) => list.length);

  for (const role of [undefined, "customer" as const]) {
    test(`${role ? "đã đăng nhập" : "khách chưa đăng nhập"}: chỉ biểu tượng, link có tên đầy đủ, không cuộn ngang`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { ...OPTS, role });
      try {
        await page.goto("/");
        await expect(logoLink(page)).toHaveAccessibleName(/sports-facility\s*management/);
        await expect(logoLink(page)).not.toHaveAttribute("aria-label");
        expect(await visibleTextClipped(page)).toBe(0);
        expect(await page.evaluate(noScrollX)).toBe(true);
        // 480px: chữ "sports-facility" hiện đủ, không bị cắt
        await page.setViewportSize({ width: 480, height: 667 });
        await expect(logoLink(page).getByText("sports-facility")).toBeVisible();
        expect(await visibleTextClipped(page)).toBe(0);
        expect(await page.evaluate(noScrollX)).toBe(true);
      } finally {
        await context.close();
      }
    });
  }
});

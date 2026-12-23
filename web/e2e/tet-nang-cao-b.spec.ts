import { expect, test, type Page } from "@playwright/test";
import {
  axeSerious,
  boxOf,
  expectNoHorizontalScroll,
  html,
  measureCls,
  openSeasonPage,
  overlaps,
  pseudo,
  pseudoBox,
  settle,
  tetConfig,
  type Box,
  type Role,
  type Scope,
} from "./season-support";
import { accountMenuTrigger, openAccountMenu } from "./support";

// Tết nâng cao, PR B (A bông mai logo, B dây đèn lồng, E chân trang, J thanh bên admin, K / L minh hoạ đầu
// trang): TC-1710..1732, 1739, 1742, 1744, 1748. Viết theo docs/features/tet-nang-cao/test-cases.md.
// KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR. Hình là hình thật (preview/assets): test chỉ kiểm hình học,
// thuộc tính và request, không so ảnh.

const LOGO = '[data-season-slot="logo"]';
const NAV = '[data-season-slot="nav"]';
const FOOTER = '[data-season-slot="footer"]';
const SIDEBAR = '[data-season-slot="sidebar"]';
const HEAD = '[data-season-frame^="head-"]';

const tet = (scope: Scope) => ({ seasons: [tetConfig("ON", scope)] });
const off = { seasons: [tetConfig("OFF", "SITE_FX")] };
const toggle = { seasons: [tetConfig("ON", "TOGGLE")] };

/** 5 trang có minh hoạ đầu trang và hình của từng trang. */
const HEAD_PAGES: Array<[string, Role, string, string]> = [
  ["/admin", "admin", "head-admin", "dau-admin"],
  ["/staff", "staff", "head-staff", "dau-staff"],
  ["/staff/inbox", "staff", "head-inbox", "dau-inbox"],
  ["/staff/tasks", "staff", "head-tasks", "dau-tasks"],
  ["/account/bookings", "customer", "head-bookings", "dau-don"],
];
/** Trang ngoài phạm vi K / L (AC-05.4). */
const NO_HEAD_PAGES: Array<[string, Role]> = [
  ["/staff/scan", "staff"],
  ["/account", "customer"],
  ["/account/password", "customer"],
];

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

const content = (page: Page, selector: string, which: "::before" | "::after") =>
  pseudo(page, selector, which, "content");

// ---------------------------------------------------------------------------------------------
test.describe("US-04 logo, dây đèn lồng, chân trang (A, B, E)", () => {
  test("TC-1710 / TC-1711: SITE: bông mai ở góc logo, 375 px không cuộn ngang, header không đổi cao", async ({
    browser,
  }) => {
    for (const width of [1280, 375]) {
      const base = await openSeasonPage(browser, { ...off, width });
      await base.page.goto("/login");
      await settle(base.page);
      const baseLogo = await boxOf(base.page, LOGO);
      const baseNav = await boxOf(base.page, NAV);
      await base.context.close();

      const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), width });
      for (const path of ["/", "/login", "/register"]) {
        await page.goto(path);
        await settle(page);
        expect(await content(page, LOGO, "::before"), `${path} bông mai`).not.toBe("none");
        const size = await pseudo(page, LOGO, "::before", "width");
        expect(Number.parseFloat(size)).toBeGreaterThanOrEqual(16);
        expect(Number.parseFloat(size)).toBeLessThanOrEqual(20);
        expect(await pseudo(page, LOGO, "::before", "animation-name")).toBe("none");
        await expectNoHorizontalScroll(page, `${path} ${width}px`);
      }
      await page.goto("/login");
      await settle(page);
      expect(await boxOf(page, LOGO)).toEqual(baseLogo);
      expect((await boxOf(page, NAV))?.bottom).toBe(baseNav?.bottom);
      await context.close();
    }
  });

  test("TC-1712 / TC-1713: dây đèn cao 14 px, z-index 20, vạch vàng nav::after còn; menu tài khoản nằm trên dây", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), role: "customer" });
    await page.goto("/");
    await settle(page);
    expect(await content(page, NAV, "::before")).not.toBe("none");
    expect(await pseudo(page, NAV, "::before", "height")).toBe("14px");
    expect(await pseudo(page, NAV, "::before", "z-index")).toBe("20");
    expect(await pseudo(page, NAV, "::before", "pointer-events")).toBe("none");
    expect(await pseudo(page, NAV, "::before", "animation-name")).toBe("none");
    expect(await content(page, NAV, "::after")).not.toBe("none");
    // Nút tài khoản mở menu: phần tử tại điểm giữa menu phải là menu, không phải dây (dây pointer-events none)
    await expect(accountMenuTrigger(page)).toBeVisible();
    await openAccountMenu(page);
    const menu = page.getByRole("menu").first();
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    expect(box).not.toBeNull();
    // menu thật sự nằm chồng lên vùng dây (nếu không thì kiểm bên dưới không có ý nghĩa)
    const navBox = await boxOf(page, NAV);
    expect(box!.y).toBeLessThan(navBox!.bottom + 14);
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('[role="menu"]') !== null,
      [box!.x + box!.width / 2, box!.y + 4],
    );
    expect(hit).toBe(true);
    await context.close();
  });

  test("TC-1714 / TC-1715: SITE_FX đung đưa 3 lần ở khu khách; admin / staff, SITE, giảm chuyển động thì tĩnh", async ({
    browser,
  }) => {
    const fx = await openSeasonPage(browser, tet("SITE_FX"));
    await fx.page.goto("/");
    await settle(fx.page);
    expect(await pseudo(fx.page, NAV, "::before", "animation-name")).toBe("tet-dua");
    expect(await pseudo(fx.page, NAV, "::before", "animation-iteration-count")).toBe("3");
    expect(
      Number.parseFloat(await pseudo(fx.page, NAV, "::before", "animation-duration")),
    ).toBeGreaterThanOrEqual(1);
    await fx.context.close();

    for (const [setup, role, path, label] of [
      [tet("SITE_FX"), "admin", "/admin", "admin SITE_FX"],
      [tet("SITE_FX"), "staff", "/staff", "staff SITE_FX"],
      [tet("SITE"), undefined, "/", "SITE"],
      [{ ...tet("SITE_FX"), reducedMotion: true }, undefined, "/", "giảm chuyển động"],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, { ...setup, role });
      await page.goto(path);
      await settle(page);
      expect(await content(page, NAV, "::before"), label).not.toBe("none"); // dây vẫn hiện
      expect(await pseudo(page, NAV, "::before", "animation-name"), label).toBe("none");
      await context.close();
    }
  });

  test("TC-1716: 375 px: dây đèn giãn đều (round), không cuộn ngang", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), width: 375 });
    await page.goto("/");
    await settle(page);
    expect(await pseudo(page, NAV, "::before", "background-repeat")).toContain("round");
    await expectNoHorizontalScroll(page, "/ 375px");
    await context.close();
  });

  test("TC-1717 / TC-1718: chân trang: dải 6 px, cành mai chồi ≤ 36 px, thu nhỏ < 640, ẩn < 360, không giao liên kết", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, tet("SITE"));
    await page.goto("/");
    await settle(page);
    expect(await pseudo(page, FOOTER, "::before", "border-top-width")).toBe("6px");
    expect(await pseudo(page, FOOTER, "::after", "width")).toBe("112px");
    const branch = await pseudoBox(page, FOOTER, "::after");
    expect(branch).not.toBeNull();
    const footer = await boxOf(page, FOOTER);
    expect(footer!.top - branch!.top).toBeLessThanOrEqual(36);
    const links = await textBoxes(page, `${FOOTER} a, ${FOOTER} p`);
    for (const b of links) expect(overlaps(branch!, b)).toBe(false);
    for (const [width, expectWidth, hidden] of [
      [639, "72px", false],
      [640, "112px", false],
      [360, "72px", false],
      [359, "72px", true],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      await settle(page);
      expect(await pseudo(page, FOOTER, "::after", "width"), `${width}px`).toBe(expectWidth);
      const shown = (await pseudo(page, FOOTER, "::after", "display")) !== "none";
      expect(shown, `${width}px`).toBe(!hidden);
      await expectNoHorizontalScroll(page, `${width}px`);
    }
    await context.close();
  });

  test("TC-1719: A, B, E có ở /admin và /staff", async ({ browser }) => {
    for (const [path, role] of [
      ["/admin", "admin"],
      ["/staff", "staff"],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), role });
      await page.goto(path);
      await settle(page);
      // Chân trang của khách bị ẩn ở /admin/* (HideInAdmin, wave2 điểm 9) nên E chỉ kiểm ở /staff.
      const hasFooter = path !== "/admin";
      await expect(page.locator(FOOTER)).toHaveCount(hasFooter ? 1 : 0);
      for (const [sel, which] of [
        [LOGO, "::before"],
        [NAV, "::before"],
        ...(hasFooter
          ? ([
              [FOOTER, "::before"],
              [FOOTER, "::after"],
            ] as const)
          : []),
      ] as const)
        expect(await content(page, sel, which), `${path} ${sel}${which}`).not.toBe("none");
      await context.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-05 thanh bên admin (J)", () => {
  test("TC-1722 / TC-1723: chỉ mục aria-current có nền Tết + bông mai; axe không lỗi tương phản, Sáng và Tối", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE"),
        role: "admin",
        dark,
      });
      await page.goto("/admin/bookings");
      await settle(page);
      const current = `${SIDEBAR} [aria-current="page"]`;
      await expect(page.locator(current)).toHaveCount(1);
      expect(await pseudo(page, current, "::after", "width")).toBe("14px");
      const bg = await page
        .locator(current)
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      // quy --season-accent-soft ra rgb bằng một phần tử thử, rồi so với nền mục đang chọn
      const soft = await page.evaluate(() => {
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--season-accent-soft)";
        document.body.append(probe);
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      });
      expect(soft).not.toBe("rgba(0, 0, 0, 0)");
      expect(bg).toBe(soft);
      const shadow = await page
        .locator(current)
        .first()
        .evaluate((el) => getComputedStyle(el).boxShadow);
      expect(shadow).toMatch(/\b3px 0px 0px 0px inset\b|inset 3px 0px 0px/);
      expect(
        (await axeSerious(page)).filter((v) => v.startsWith("color-contrast")),
        dark ? "Tối" : "Sáng",
      ).toEqual([]);
      await context.close();
    }
  });

  test("TC-1724: thu gọn thì bỏ bông mai; ngăn kéo < 1024 px không đổi", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), role: "admin" });
    await page.goto("/admin/bookings");
    await settle(page);
    await page.getByRole("button", { name: "Thu gọn menu" }).click();
    await expect(page.locator(`${SIDEBAR}[data-collapsed]`)).toBeVisible();
    expect(await pseudo(page, `${SIDEBAR} [aria-current="page"]`, "::after", "display")).toBe(
      "none",
    );
    await page.setViewportSize({ width: 375, height: 800 });
    await page.getByRole("button", { name: "Mở menu" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    expect(
      await drawer
        .locator('[aria-current="page"]')
        .first()
        .evaluate((el) => getComputedStyle(el, "::after").content),
    ).toBe("none");
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("US-05, US-06 đầu trang khu làm việc và Đơn của tôi (K, L)", () => {
  for (const [path, role, frame, image] of HEAD_PAGES)
    test(`TC-1726 / TC-1728: ${path}: hình ${image} cao 32 px ở ≥ 1024, không có ở < 1024 và không request`, async ({
      browser,
    }) => {
      const wide = await openSeasonPage(browser, { ...tet("SITE"), role, width: 1280 });
      await wide.page.goto(path);
      await settle(wide.page);
      const selector = `[data-season-frame="${frame}"]`;
      expect(await content(wide.page, selector, "::after")).not.toBe("none");
      expect(await pseudo(wide.page, selector, "::after", "height")).toBe("32px");
      expect(await pseudo(wide.page, selector, "::after", "pointer-events")).toBe("none");
      expect(await pseudo(wide.page, selector, "::after", "animation-name")).toBe("none");
      expect(wide.requests.some((r) => r.includes(image))).toBe(true);
      // Không giao chữ của đầu trang (h1, mô tả, tab, nút)
      const art = await pseudoBox(wide.page, selector, "::after");
      expect(art).not.toBeNull();
      // Hình nằm trong dải đệm phía trên tiêu đề; phần đè lên dây đèn dưới thanh điều hướng (nav + 14 px)
      // tối đa ~10 px (đã chấp nhận, giống Noel; xem design "Lệch so với thiết kế khi code PR B")
      const nav = await boxOf(wide.page, NAV);
      expect(nav).not.toBeNull();
      const stringBottom = nav!.bottom + 1 + 14;
      expect(art!.top, `${path}: hình đè dây quá 10 px`).toBeGreaterThanOrEqual(
        stringBottom - 10 - 1,
      );
      // Hình không giao chữ nào của vùng nội dung chính
      for (const b of await textBoxes(wide.page, "main"))
        expect(overlaps(art!, b), `${path} giao chữ của main`).toBe(false);
      for (const b of await textBoxes(
        wide.page,
        `${selector} h1, ${selector} a, ${selector} button, ${selector} p`,
      ))
        expect(overlaps(art!, b), `${path} giao chữ`).toBe(false);
      await wide.context.close();

      for (const width of [375, 1023]) {
        const narrow = await openSeasonPage(browser, { ...tet("SITE"), role, width });
        await narrow.page.goto(path);
        await settle(narrow.page);
        expect(await content(narrow.page, selector, "::after"), `${width}px`).toBe("none");
        expect(narrow.requests.some((r) => r.includes("/themes/tet/dau-"))).toBe(false);
        await expectNoHorizontalScroll(narrow.page, `${path} ${width}px`);
        await narrow.context.close();
      }
      const edge = await openSeasonPage(browser, { ...tet("SITE"), role, width: 1024 });
      await edge.page.goto(path);
      await settle(edge.page);
      expect(await content(edge.page, selector, "::after"), "1024px").not.toBe("none");
      await edge.context.close();
    });

  test("TC-1727: /staff/inbox: hình nằm trong khung, góc phải hàng tiêu đề, không giao h1", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), role: "staff" });
    await page.goto("/staff/inbox");
    await settle(page);
    const frame = '[data-season-frame="head-inbox"]';
    expect(await pseudo(page, frame, "::after", "top")).toBe("12px");
    expect(await pseudo(page, frame, "::after", "right")).toBe("32px");
    const art = await pseudoBox(page, frame, "::after");
    const host = await boxOf(page, frame);
    expect(art!.top).toBeGreaterThanOrEqual(host!.top);
    for (const b of await textBoxes(page, `${frame} h1`)) expect(overlaps(art!, b)).toBe(false);
    await context.close();
  });

  for (const [path, role] of NO_HEAD_PAGES)
    test(`TC-1729: ${path} không có minh hoạ K / L`, async ({ browser }) => {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE"),
        role,
        width: 1280,
      });
      await page.goto(path);
      await settle(page);
      await expect(page.locator(HEAD)).toHaveCount(0);
      expect(await html(page).getAttribute("data-season")).toBe("tet");
      await context.close();
    });

  test("TC-1730: /admin, /staff không có trang trí Tết trong bảng, không tải GSAP", async ({
    browser,
  }) => {
    for (const [path, role] of [
      ["/admin", "admin"],
      ["/staff", "staff"],
      ["/admin/tasks", "admin"],
      ["/admin/calendar", "admin"],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, { ...tet("SITE_FX"), role });
      await page.goto(path);
      await settle(page);
      const inside = await page
        .locator("main table, main [role='grid'], main canvas, main svg.recharts-surface")
        .evaluateAll(
          (els) =>
            els.filter(
              (el) =>
                getComputedStyle(el, "::before").content !== "none" ||
                getComputedStyle(el, "::after").content !== "none",
            ).length,
        );
      expect(inside, path).toBe(0);
      expect(
        await page.evaluate(
          () =>
            document.getAnimations().filter(
              (a) =>
                // Chỉ xét animation Tết trong vùng làm việc (main); skeleton / spinner sẵn có được lặp vô hạn,
                // Rái Cá Tết ở nút chat nổi (tet-theme PR2, ngoài main) không thuộc phạm vi chức năng này
                a instanceof CSSAnimation &&
                a.animationName.startsWith("tet") &&
                ((a.effect as KeyframeEffect | null)?.target?.closest("main") ?? null) !== null &&
                a.effect?.getTiming().iterations === Infinity,
            ).length,
        ),
        `${path}: không có animation Tết lặp vô hạn`,
      ).toBe(0);
      await context.close();
    }
  });

  test("TC-1731: quyền không đổi: khách mở /staff, /admin vẫn bị chặn", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { ...tet("SITE"), role: "customer" });
    for (const path of ["/staff", "/admin"]) {
      await page.goto(path);
      await settle(page);
      // Trang khu bị chặn giữ URL và hiện thông báo không có quyền (như TC-252, TC-565); không lộ minh hoạ đầu trang
      await expect(
        page.getByRole("heading", { level: 1, name: "Bạn không có quyền truy cập trang này" }),
        path,
      ).toBeVisible();
      await expect(page.locator('[data-season-frame^="head-"]'), path).toHaveCount(0);
    }
    await context.close();
  });
});

// ---------------------------------------------------------------------------------------------
test.describe("chéo PR B: Network, CLS, cuộn ngang, giảm chuyển động, axe", () => {
  for (const [label, setup] of [
    ["chế độ Tắt", off],
    ["mức TOGGLE", toggle],
  ] as const)
    test(`${label}: không request hình PR B, pseudo không có nội dung`, async ({ browser }) => {
      const { page, context, requests } = await openSeasonPage(browser, { ...setup });
      await page.goto("/");
      await settle(page);
      expect(
        requests.filter((r) => /day-den|canh-mai-chan|vien-othoi|\/dau-|bong-mai/.test(r)),
      ).toEqual([]);
      expect(await content(page, NAV, "::before")).toBe("none");
      expect(await content(page, LOGO, "::before")).toBe("none");
      expect(await content(page, FOOTER, "::after")).toBe("none");
      await context.close();
    });

  test("TC-1739: CLS = 0 ở /account/bookings, /admin, /staff và /", async ({ browser }) => {
    for (const [path, role] of [
      ["/", undefined],
      ["/account/bookings", "customer"],
      ["/admin", "admin"],
      ["/staff", "staff"],
    ] as const) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE_FX"),
        role,
        width: 1280,
      });
      const cls = await measureCls(page, async () => {
        await page.goto(path);
        await settle(page);
      });
      // Cùng ngưỡng với PR A (B-2, chủ dự án chấp nhận 2026-12-23): Tết thêm ≈ 0,002 ở "/"; đo lại bằng Lighthouse
      expect(cls, path).toBeLessThanOrEqual(0.01);
      await context.close();
    }
  });

  test("TC-1740: tet-plus.css tới trễ 500 ms: CLS = 0", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, tet("SITE"));
    await page.route("**/themes/tet-plus.css*", async (route) => {
      await new Promise((r) => setTimeout(r, 500));
      await route.continue();
    });
    const cls = await measureCls(page, async () => {
      await page.goto("/");
      await settle(page);
    });
    expect(cls).toBe(0);
    await context.close();
  });

  test("TC-1744: 375 px không cuộn ngang ở 5 trang khu làm việc / tài khoản", async ({
    browser,
  }) => {
    for (const [path, role] of HEAD_PAGES) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE_FX"),
        role,
        width: 375,
      });
      await page.goto(path);
      await settle(page);
      await expectNoHorizontalScroll(page, path);
      await context.close();
    }
  });

  test("TC-1748: giảm chuyển động: không animation nào của A, B, E", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...tet("SITE_FX"),
      reducedMotion: true,
    });
    await page.goto("/");
    await settle(page);
    const names = await page.evaluate(() =>
      document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? ""),
    );
    expect(names.filter((n) => n === "tet-dua")).toEqual([]);
    await context.close();
  });

  test("TC-1742 / TC-1746: dây đèn (nav::before) không giao h1; bông mai logo không giao chữ logo; axe không lỗi tương phản Sáng và Tối", async ({
    browser,
  }) => {
    for (const dark of [false, true]) {
      const { page, context } = await openSeasonPage(browser, {
        ...tet("SITE_FX"),
        dark,
        width: 375,
      });
      await page.goto("/login");
      await settle(page);
      const string = await pseudoBox(page, NAV, "::before");
      const h1 = await boxOf(page, "h1");
      expect(string).not.toBeNull();
      expect(h1).not.toBeNull();
      expect(overlaps(string!, h1!), "dây đèn giao h1").toBe(false);
      // A: bông mai ở góc logo không đè chữ logo ("sports-facility")
      const mai = await pseudoBox(page, LOGO, "::before");
      expect(mai).not.toBeNull();
      // Chữ logo là phần tử kề sau khung biểu tượng (slot logo chỉ bọc biểu tượng)
      const logoText = await textBoxes(page, `${LOGO} + span`);
      expect(logoText.length).toBeGreaterThan(0);
      for (const b of logoText) expect(overlaps(mai!, b), "bông mai giao chữ logo").toBe(false);
      expect((await axeSerious(page)).filter((v) => v.startsWith("color-contrast"))).toEqual([]);
      await context.close();
    }
  });

  test("TC-1742: J bông mai 14 px của mục đang chọn không giao nhãn dài nhất của thanh bên mở rộng", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      ...tet("SITE"),
      role: "admin",
      width: 1280,
    });
    await page.goto("/admin/bookings");
    await settle(page);
    const current = `${SIDEBAR} [aria-current="page"]`;
    await expect(page.locator(current)).toHaveCount(1);
    const mai = await pseudoBox(page, current, "::after");
    expect(mai).not.toBeNull();
    const labels = await textBoxes(page, `${SIDEBAR} a`);
    expect(labels.length).toBeGreaterThan(0);
    const longest = labels.reduce((a, b) => (b.right - b.left > a.right - a.left ? b : a));
    // nhãn dài nhất nằm ở mục khác nên so theo chiều ngang: bông mai (bên phải mục) phải ở phải mép chữ dài nhất
    expect(mai!.left, "bông mai nằm sau chữ dài nhất").toBeGreaterThanOrEqual(longest.right - 0.5);
    // và không giao chữ của chính mục đang chọn
    for (const b of await textBoxes(page, current))
      expect(overlaps(mai!, b), "bông mai giao chữ mục đang chọn").toBe(false);
    await context.close();
  });
});

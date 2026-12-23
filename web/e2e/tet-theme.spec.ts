import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { ACCOUNTS } from "./env";
import {
  baselineCls,
  expectNoHorizontalScroll,
  expectNoNoelShift,
  html,
  measureCls,
  noelConfig,
  openSeasonPage,
  settle,
  tetConfig,
  vnTime,
  type Mode,
  type Scope,
} from "./season-support";

// Giao diện Tết, PR1 – nền Tết (tet-theme FE-9): TC-1549..1555, 1557, 1559. Viết theo
// docs/features/tet-theme/test-cases.md. KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR.
// Giờ VN đặt bằng `page.clock.setFixedTime` (qua `now` của openSeasonPage); cấu hình dựng bằng cách thay JSON
// `<script id="sfc-seasons">` như seasonal-themes.spec.ts, nên không phụ thuộc cache 60 giây của máy chủ.

const IN_SEASON = vnTime("2027-02-05T12:00:00"); // mùng 1 = 06/02/2027, trong 30/01 → 12/02
const NOEL_SEASON = vnTime("2026-12-18T12:00:00");

const themeToggle = (page: Page) => page.getByRole("switch", { name: "Giao diện tối" });

/** Màu của một giá trị CSS (hex / color-mix...) đọc qua canvas 1x1 → [r, g, b] (không so chuỗi computed). */
async function canvasRgb(page: Page, cssColor: string): Promise<[number, number, number]> {
  return page.evaluate((color) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as [number, number, number];
  }, cssColor);
}

const lum = ([r, g, b]: [number, number, number]) => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Giá trị của một biến CSS trên <html> (đã trim). */
const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

async function closeAll(...contexts: BrowserContext[]) {
  for (const context of contexts) await context.close();
}

test.describe("Tết: khoảng ngày, không nháy, nút gạt, màu (khách chưa đăng nhập)", () => {
  test("TC-1549: biên ngày giờ VN theo âm lịch (29/01 23:59 → không; 30/01 00:00 → có; 12/02 23:59 → có; 13/02 00:00 → không)", async ({
    browser,
  }) => {
    const cases: Array<[string, boolean]> = [
      ["2027-01-29T23:59:00", false],
      ["2027-01-30T00:00:00", true],
      ["2027-02-12T23:59:00", true],
      ["2027-02-13T00:00:00", false],
    ];
    // Cùng 4 mốc ở 3 múi giờ máy: giờ VN do script tính (UTC + 7), không phụ thuộc múi giờ trình duyệt
    const timezones = ["Asia/Ho_Chi_Minh", "America/New_York", "Asia/Tokyo"];
    for (const [timezoneId, [time, shown]] of timezones.flatMap((tz) =>
      cases.map((c) => [tz, c] as const),
    )) {
      const { page, context, requests } = await openSeasonPage(browser, {
        seasons: [tetConfig("AUTO", "SITE"), noelConfig("AUTO", "SITE")],
        now: vnTime(time),
        timezoneId,
      });
      await page.goto("/");
      await settle(page);
      if (shown) {
        await expect(html(page), `${timezoneId} ${time}`).toHaveAttribute("data-season", "tet");
        await expect(html(page), `${timezoneId} ${time}`).toHaveAttribute(
          "data-season-zodiac",
          "dinh-mui",
        );
      } else {
        await expect(html(page), `${timezoneId} ${time}`).not.toHaveAttribute("data-season", /.+/);
        await expect(html(page), `${timezoneId} ${time}`).not.toHaveAttribute(
          "data-season-zodiac",
          /.+/,
        );
        expect(
          requests.filter((p) => p.startsWith("/themes/tet")),
          `${timezoneId} ${time}: không tải tet.css ngoài mùa`,
        ).toEqual([]);
      }
      await context.close();
    }
  });

  test("TC-1550: giao diện Tối đã lưu, trong mùa Tết: data-season + dark có sẵn trước lần vẽ đầu, màu không đổi sau hydrate", async ({
    browser,
  }) => {
    for (const scope of ["SITE", "SITE_FX"] as const) {
      const { page, context } = await openSeasonPage(browser, {
        seasons: [tetConfig("AUTO", scope)],
        now: IN_SEASON,
        dark: true,
      });
      await page.addInitScript(() => {
        const snap = () => {
          const root = document.documentElement;
          return {
            season: root.getAttribute("data-season"),
            scope: root.getAttribute("data-season-scope"),
            dark: root.classList.contains("dark"),
            accent: getComputedStyle(root).getPropertyValue("--season-accent").trim(),
          };
        };
        const w = window as unknown as { __snaps: Record<string, unknown> };
        w.__snaps = {};
        document.addEventListener("DOMContentLoaded", () => {
          w.__snaps["dcl"] = snap();
          requestAnimationFrame(() => (w.__snaps["raf"] = snap()));
        });
      });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      const snaps = await page.evaluate(
        () => (window as unknown as { __snaps: Record<string, unknown> }).__snaps,
      );
      const late = await page.evaluate(() => ({
        season: document.documentElement.getAttribute("data-season"),
        scope: document.documentElement.getAttribute("data-season-scope"),
        dark: document.documentElement.classList.contains("dark"),
        accent: getComputedStyle(document.documentElement)
          .getPropertyValue("--season-accent")
          .trim(),
      }));
      expect(late).toMatchObject({ season: "tet", dark: true, accent: "#f2b705" });
      expect(snaps["dcl"], `${scope} tại DOMContentLoaded`).toEqual(late);
      expect(snaps["raf"], `${scope} ở khung hình đầu`).toEqual(late);
      await context.close();
    }
  });

  test("TC-1551: mức SITE, Sáng và Tối, 375 và 1280: nút gạt có mai / đèn lồng, kích thước không đổi, màu nhấn đạt AA, --primary giữ nguyên", async ({
    browser,
  }) => {
    for (const width of [375, 1280]) {
      for (const dark of [false, true]) {
        const label = `${width}px ${dark ? "Tối" : "Sáng"}`;
        const off = await openSeasonPage(browser, {
          seasons: [tetConfig("OFF", "SITE")],
          now: IN_SEASON,
          dark,
          width,
        });
        await off.page.goto("/");
        await expect(themeToggle(off.page)).toBeVisible();
        const offBox = await themeToggle(off.page).boundingBox();
        const offPrimary = await cssVar(off.page, "--primary");
        await off.context.close();

        const { page, context } = await openSeasonPage(browser, {
          seasons: [tetConfig("AUTO", "SITE")],
          now: IN_SEASON,
          dark,
          width,
        });
        await page.goto("/");
        await settle(page);
        await expect(html(page)).toHaveAttribute("data-season", "tet");
        const toggle = themeToggle(page);
        await expect(toggle).toBeVisible();
        const box = await toggle.boundingBox();
        expect(box?.width, `${label}: bề rộng nút`).toBe(offBox?.width);
        expect(box?.height, `${label}: chiều cao nút`).toBe(offBox?.height);
        await expect(toggle).toHaveAttribute("aria-label", "Giao diện tối");

        // Sáng: cành mai; Tối: đèn lồng; không còn trang trí Noel
        const shown = (selector: string) =>
          page
            .locator(selector)
            .first()
            .evaluate((el) => getComputedStyle(el).display !== "none");
        expect(await shown(".tt-mai"), `${label}: mai`).toBe(!dark);
        expect(await shown(".tt-lantern"), `${label}: đèn lồng`).toBe(dark);
        expect(await shown(".tt-noel"), `${label}: nhóm Noel`).toBe(false);

        // Màu nhấn đọc bằng canvas: Sáng #8a6500, Tối #f2b705, đạt 4,5:1 trên nền trang
        const accent = await canvasRgb(page, await cssVar(page, "--season-accent"));
        const background = await canvasRgb(page, await cssVar(page, "--background"));
        expect(
          contrast(accent, background),
          `${label}: tương phản màu nhấn`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(await cssVar(page, "--season-accent")).toBe(dark ? "#f2b705" : "#8a6500");
        // --primary không đổi so với khi tắt mùa
        expect(await cssVar(page, "--primary"), `${label}: --primary`).toBe(offPrimary);
        // Gạch chân thanh điều hướng có mặt (tet.css đã tải ở mức SITE)
        await expect(page.locator('link[href*="/themes/tet.css"]')).toHaveCount(1);
        const underline = await page
          .locator('[data-season-slot="nav"]')
          .first()
          .evaluate((el) => getComputedStyle(el, "::after").content);
        expect(underline, `${label}: gạch chân nav`).not.toBe("none");
        await context.close();
      }
    }
  });

  test("TC-1553: Tết tắt / ngoài mùa / mức TOGGLE → không có request /themes/tet*; mức SITE trong mùa có đúng 1 request tet.css", async ({
    browser,
  }) => {
    const none: Array<{ label: string; mode: Mode; scope: Scope; now: Date }> = [
      { label: "OFF", mode: "OFF", scope: "SITE_FX", now: IN_SEASON },
      {
        label: "AUTO ngoài mùa (05/01/2027)",
        mode: "AUTO",
        scope: "SITE_FX",
        now: vnTime("2027-01-05T12:00:00"),
      },
      { label: "TOGGLE trong mùa", mode: "AUTO", scope: "TOGGLE", now: IN_SEASON },
    ];
    for (const c of none) {
      const { page, requests, context } = await openSeasonPage(browser, {
        seasons: [tetConfig(c.mode, c.scope)],
        now: c.now,
      });
      await page.goto("/");
      await settle(page);
      expect(
        requests.filter((p) => p.startsWith("/themes/tet")),
        c.label,
      ).toEqual([]);
      await context.close();
    }
    const { page, requests, context } = await openSeasonPage(browser, {
      seasons: [tetConfig("AUTO", "SITE")],
      now: IN_SEASON,
    });
    await page.goto("/");
    await settle(page);
    expect(requests.filter((p) => p === "/themes/tet.css")).toHaveLength(1);
    expect(requests.filter((p) => p.startsWith("/themes/noel"))).toEqual([]);
    await context.close();
  });

  test("TC-1554: cấu hình nhúng hỏng → dùng mặc định trong code (Tết AUTO, chỉ nút gạt) theo bảng ngày; trang vẫn hiện", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { now: IN_SEASON });
    await page.unroute("**/*");
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /(<script[^>]*id="sfc-seasons"[^>]*>)[\s\S]*?(<\/script>)/,
        (_all, open: string, close: string) => `${open}{"bad":1${close}`,
      );
      const headers = { ...response.headers() };
      delete headers["content-encoding"];
      delete headers["transfer-encoding"];
      headers["content-length"] = String(Buffer.byteLength(body));
      return route.fulfill({ response, body, headers });
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(html(page)).toHaveAttribute("data-season", "tet");
    await expect(html(page)).toHaveAttribute("data-season-scope", "toggle");
    // Mức TOGGLE: nút gạt có mai (Sáng), đọc display thay vì so chuỗi màu
    await expect(page.locator(".tt-mai").first()).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: /lỗi/i })).toHaveCount(0);
    await context.close();
  });

  test("TC-1559: 375px, SITE_FX, Sáng và Tối trên / và /venues: không cuộn ngang, Tết không gây dịch bố cục (CLS đo sau khi trang đứng yên)", async ({
    browser,
  }) => {
    for (const path of ["/", "/venues"]) {
      for (const dark of [false, true]) {
        const setup = { width: 375, height: 800, now: IN_SEASON, dark } as const;
        // Lấy nhỏ nhất của 3 lần đo cho cả hai bên: nhiễu nền của thanh header (0,002-0,006, lúc có lúc không) bị loại,
        // còn lỗi thật của Tết (Hero nhảy bố cục khi hydrate, B-2) ≈ 0,056 thì lần nào cũng có.
        const baselines: number[] = [];
        for (let i = 0; i < 3; i += 1)
          baselines.push(
            await baselineCls(browser, { ...setup, seasons: [tetConfig("OFF", "SITE_FX")] }, path),
          );
        const baseline = Math.min(...baselines);
        const { page, context } = await openSeasonPage(browser, {
          ...setup,
          seasons: [tetConfig("AUTO", "SITE_FX")],
        });
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        await expectNoHorizontalScroll(page, `${path} ${dark ? "Tối" : "Sáng"}`);
        await expectNoNoelShift(page, `${path} ${dark ? "Tối" : "Sáng"}`, async () => {
          await page.reload();
          await page.evaluate(() => document.fonts.ready);
        });
        const runs: number[] = [];
        for (let i = 0; i < 3; i += 1)
          runs.push(
            await measureCls(page, async () => {
              await page.reload();
              await page.evaluate(() => document.fonts.ready);
            }),
          );
        const cls = Math.min(...runs);
        expect(
          cls - baseline,
          `${path} ${dark ? "Tối" : "Sáng"}: CLS so với tắt mùa (bật ${runs.join(", ")}; tắt ${baselines.join(", ")})`,
        ).toBeLessThanOrEqual(0.003);
        await context.close();
      }
    }
  });
});

test.describe("Quản lý: /admin/settings, xem trước và cảnh báo trùng Noel", () => {
  test.use({ storageState: ACCOUNTS.admin.file });

  /** Trả Tết và Noel về mặc định (dùng ở `finally` của bài ghi dữ liệu thật). */
  async function resetThemes(context: BrowserContext) {
    const list = await context.request.get("/api/admin/seasonal-themes");
    const body = (await list.json()) as {
      data: { themes: Array<{ id: string; version: number }> };
    };
    const version = (id: string) => body.data.themes.find((t) => t.id === id)?.version ?? 0;
    if (version("tet") > 0)
      await context.request.put("/api/admin/seasonal-themes/tet", {
        data: { mode: "AUTO", scope: "TOGGLE", version: version("tet") },
      });
    if (version("noel") > 0)
      await context.request.put("/api/admin/seasonal-themes/noel", {
        data: {
          mode: "AUTO",
          scope: "TOGGLE",
          start: { month: 12, day: 1 },
          end: { month: 1, day: 6 },
          version: version("noel"),
        },
      });
  }

  test("TC-1552: đang mùa Noel (SITE_FX), Quản lý xem trước Tết SITE_FX: hiện Tết, tet.css được tải (đổi href), tắt xem trước trả về Noel", async ({
    browser,
  }) => {
    const { page, context, requests } = await openSeasonPage(browser, {
      role: "admin",
      seasons: [noelConfig("AUTO", "SITE_FX"), tetConfig("AUTO", "TOGGLE")],
      now: NOEL_SEASON,
    });
    await page.goto("/admin/settings");
    await expect(html(page)).toHaveAttribute("data-season", "noel");
    const card = page.getByRole("form", { name: "Tết", exact: true });
    await card.locator('input[name="scope"][value="SITE_FX"]').check();
    await card.getByRole("button", { name: "Xem trước" }).click();
    await expect(html(page)).toHaveAttribute("data-season", "tet");
    await expect(html(page)).toHaveAttribute("data-season-zodiac", "dinh-mui");
    await expect(html(page)).toHaveAttribute("data-season-preview");
    await expect(page.getByText(/Đang xem trước chủ đề Tết/)).toBeVisible();
    await expect(page.locator("link#sfc-season-css")).toHaveCount(1);
    await expect(page.locator("link#sfc-season-css")).toHaveAttribute("href", /\/themes\/tet\.css/);
    await page.goto("/");
    await expect(html(page)).toHaveAttribute("data-season", "tet");
    await expect(page.locator("link#sfc-season-css")).toHaveAttribute("href", /\/themes\/tet\.css/);
    expect(requests.some((p) => p === "/themes/tet.css")).toBe(true);
    await page.getByRole("button", { name: "Tắt xem trước" }).click();
    await expect(html(page)).toHaveAttribute("data-season", "noel");
    await expect(html(page)).not.toHaveAttribute("data-season-zodiac", /.+/);
    await closeAll(context);
  });

  test("TC-1555: thẻ Tết ở /admin/settings: dòng âm lịch chỉ đọc, không có ô ngày; chọn Cả trang, Lưu, báo đã lưu", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "admin",
      seasons: [noelConfig("AUTO", "TOGGLE"), tetConfig("AUTO", "TOGGLE")],
      now: NOEL_SEASON,
    });
    try {
      await page.goto("/admin/settings");
      await expect(page.getByRole("heading", { name: "Noel", exact: true })).toBeVisible();
      const card = page.getByRole("form", { name: "Tết", exact: true });
      await expect(card).toBeVisible();
      await expect(card.getByLabel("Ngày bắt đầu")).toHaveCount(0);
      await expect(card.getByLabel("Ngày kết thúc")).toHaveCount(0);
      await expect(
        card.getByText(
          "Theo âm lịch: 23 tháng Chạp → mùng 7 tháng Giêng · Tết Đinh Mùi: 30/01/2027 → 12/02/2027",
        ),
      ).toBeVisible();
      await expect(card.getByText("Chưa tới mùa, bắt đầu 30/01/2027")).toBeVisible();
      await card.locator('input[name="scope"][value="SITE"]').check();
      await expect(
        card.getByText("Thêm màu Tết, dê con, cành mai, câu đối, dấu triện trên vé"),
      ).toBeVisible();
      await card.getByRole("button", { name: "Lưu" }).click();
      await expect(
        page
          .getByText("Đã lưu cấu hình chủ đề. Người xem khác thấy thay đổi trong khoảng 5 phút")
          .first(),
      ).toBeVisible();
    } finally {
      await resetThemes(context);
      await context.close();
    }
  });

  test("TC-1557: kéo ngày kết thúc Noel tới 31/01 rồi Lưu: cảnh báo trùng Tết, Tết thắng, vẫn lưu được", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "admin",
      seasons: [noelConfig("AUTO", "TOGGLE"), tetConfig("AUTO", "TOGGLE")],
      now: NOEL_SEASON,
    });
    try {
      await page.goto("/admin/settings");
      const noel = page.getByRole("form", { name: "Noel", exact: true });
      await noel.getByLabel("Ngày kết thúc").fill("31/01");
      await noel.getByRole("button", { name: "Lưu" }).click();
      await expect(
        page.getByText("Noel và Tết trùng ngày 30/01–31/01/2027, chỉ Tết được hiện"),
      ).toBeVisible();
      // Sau khi lưu thẻ về trạng thái chưa đổi: nút "Lưu thay đổi" tắt cho tới khi sửa tiếp
      await expect(noel.getByRole("button", { name: "Lưu thay đổi" })).toBeDisabled();
      await noel.getByLabel("Ngày kết thúc").fill("30/01");
      await expect(noel.getByRole("button", { name: "Lưu thay đổi" })).toBeEnabled();
    } finally {
      await resetThemes(context);
      await context.close();
    }
  });
});

test.describe("TC-1556: quyền mở /admin/settings (thẻ Tết) và Quản lý demo bấm Lưu", () => {
  for (const role of ["customer", "staff"] as const) {
    test(`${role}: không thấy thẻ Tết, không PUT /seasonal-themes/tet thành công`, async ({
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
      try {
        await page.goto("/admin/settings");
        await expect(page.getByRole("form", { name: "Tết", exact: true })).toHaveCount(0);
        await expect(page.getByRole("form", { name: "Noel", exact: true })).toHaveCount(0);
        await expect(page.getByRole("heading", { level: 2, name: "Chủ đề theo mùa" })).toHaveCount(
          0,
        );
        // API cũng từ chối: không dựa vào giao diện
        const response = await context.request.put("/api/admin/seasonal-themes/tet", {
          data: { mode: "AUTO", scope: "SITE", version: 0 },
        });
        expect(response.status()).toBe(403);
        expect(puts.filter((status) => status === 200)).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  test("Quản lý demo (PUT trả 403 DEMO_ACCOUNT_READONLY): thông báo tiếng Việt, form giữ nguyên, không lộ mã HTTP", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      role: "admin",
      seasons: [noelConfig("AUTO", "TOGGLE"), tetConfig("AUTO", "TOGGLE")],
      now: NOEL_SEASON,
    });
    try {
      await page.route("**/api/admin/seasonal-themes/tet", async (route) => {
        if (route.request().method() !== "PUT") return route.fallback();
        return route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "DEMO_ACCOUNT_READONLY",
              message: "Tài khoản demo không được thực hiện thao tác này",
            },
          }),
        });
      });
      await page.goto("/admin/settings");
      const card = page.getByRole("form", { name: "Tết", exact: true });
      await expect(card).toBeVisible();
      await card.locator('input[name="scope"][value="SITE"]').check();
      await card.getByRole("button", { name: "Lưu" }).click();
      await expect(
        page.getByText("Tài khoản demo không được thực hiện thao tác này").first(),
      ).toBeVisible();
      await expect(page.getByText(/403|Forbidden/)).toHaveCount(0);
      await expect(card.locator('input[name="scope"][value="SITE"]')).toBeChecked();
    } finally {
      await context.close();
    }
  });
});

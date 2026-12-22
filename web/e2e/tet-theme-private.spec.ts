import { expect, test, type Page } from "@playwright/test";
import {
  boxOf,
  noScrollX,
  openSeasonPage,
  overlaps,
  settle,
  tetConfig,
  vnTime,
  type Role,
  type Scope,
} from "./season-support";

// Giao diện Tết PR3, khu riêng tư (tet-theme FE-23): TC-1601..1617. Viết theo
// docs/features/tet-theme/test-cases.md. KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR.
// Mặc định page.clock = 05/02/2027 12:00 giờ VN (trong mùa Tết, năm Dê). Mã quét và check-in do page.route giả.

const IN_SEASON = vnTime("2027-02-05T12:00:00");
const CODE = "SFC1.101.1795000000.AbCdEfGhIjKlMnOpQrSt-_";
const COMBOS = [
  { scope: "SITE" as Scope, dark: false },
  { scope: "SITE" as Scope, dark: true },
  { scope: "SITE_FX" as Scope, dark: false },
  { scope: "SITE_FX" as Scope, dark: true },
];
const setup = (role: Role, scope: Scope, extra: Record<string, unknown> = {}) => ({
  now: IN_SEASON,
  role,
  seasons: [tetConfig("ON", scope)],
  reducedMotion: true,
  width: 375,
  height: 812,
  ...extra,
});

function fakeBooking(status: string, checkedInAt: string | null = null) {
  const start = IN_SEASON.getTime() - 5 * 60_000;
  const end = start + 60 * 60_000;
  return {
    id: 123,
    startAt: new Date(start).toISOString(),
    endAt: new Date(end).toISOString(),
    startTime: "11:55",
    endTime: "12:55",
    status,
    totalPrice: "100000",
    customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
    recurring: null,
    checkIn: {
      opensAt: new Date(start - 30 * 60_000).toISOString(),
      closesAt: new Date(end).toISOString(),
    },
    checkedInAt,
    checkedInBy: checkedInAt ? { name: "Nhân viên Demo" } : null,
    court: { id: 5, name: "Sân 1" },
    venue: { slug: "sao-mai", name: "CLB Sao Mai" },
  };
}

async function mockScan(page: Page, verifyError?: { status: number; code: string }) {
  await page.route("**/api/staff/check-in-codes/verify", (route) =>
    verifyError
      ? route.fulfill({
          status: verifyError.status,
          json: { error: { code: verifyError.code, message: "x" } },
        })
      : route.fulfill({
          json: { data: fakeBooking("CONFIRMED"), meta: { serverTime: IN_SEASON.toISOString() } },
        }),
  );
  await page.route("**/api/staff/bookings/*/check-in", (route) => {
    const at = IN_SEASON.toISOString();
    return route.fulfill({
      json: {
        data: {
          ...fakeBooking("CHECKED_IN", at),
          undo: { eventId: 7, undoUntil: new Date(IN_SEASON.getTime() + 30_000).toISOString() },
        },
        meta: { serverTime: at },
      },
    });
  });
  await page.route("**/api/staff/bookings/*/check-in/undo", (route) =>
    route.fulfill({
      json: { data: fakeBooking("CONFIRMED"), meta: { serverTime: IN_SEASON.toISOString() } },
    }),
  );
}

async function enterCode(page: Page) {
  await page.getByLabel("Nhập mã check-in").fill(CODE);
  await page.getByLabel("Nhập mã check-in").press("Enter");
}

/** Hộp của các dòng chữ thật trong phần tử (Range), để biết hoa văn có nằm sau chữ không. */
const textBoxes = (page: Page, selector: string) =>
  page.locator(selector).evaluate((root) => {
    const out: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    return out;
  });

const box = (r: DOMRect | { x: number; y: number; width: number; height: number }) => ({
  left: r.x,
  top: r.y,
  right: r.x + r.width,
  bottom: r.y + r.height,
});

test.describe("TC-1601 TC-1602 TC-1603 màn quét: khung, dải, dê chờ", () => {
  for (const { scope, dark } of COMBOS) {
    test(`${scope} ${dark ? "Tối" : "Sáng"}`, async ({ browser }) => {
      const { page, context } = await openSeasonPage(browser, setup("staff", scope, { dark }));
      await mockScan(page);
      await page.goto("/staff/scan");
      await settle(page);
      const head = '[data-season-frame="scan-head"]';
      // Nhãn đỏ nằm trong hàng tiêu đề nhưng không đè chữ; hàng không cao thêm
      const after = await page.locator(head).evaluate((el) => {
        const s = getComputedStyle(el, "::after");
        const r = el.getBoundingClientRect();
        return { w: parseFloat(s.width), h: parseFloat(s.height), right: r.right, top: r.top };
      });
      const texts = await textBoxes(page, head);
      const tag = {
        left: after.right - after.w,
        right: after.right,
        top: after.top,
        bottom: after.top + after.h,
      };
      for (const t of texts) expect(overlaps(tag, t)).toBe(false);
      // Dê chờ ≤ 64 px, ngoài camera và nhóm nút
      const idle = await page.locator('[data-season-frame="scan-idle"]').boundingBox();
      expect(idle).not.toBeNull();
      expect(Math.max(idle!.width, idle!.height)).toBeLessThanOrEqual(64);
      for (const sel of ["video", "#manual-code", "[role=switch]"]) {
        const b = await boxOf(page, sel);
        if (b) expect(overlaps(box(idle!), b), sel).toBe(false);
      }
      expect(await page.evaluate(noScrollX)).toBe(true);
      await context.close();
    });
  }

  test("TC-1603 nhập mã tay ra kết quả thì dê chờ ẩn", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, setup("staff", "SITE"));
    await mockScan(page);
    await page.goto("/staff/scan");
    await settle(page);
    await expect(
      page.locator('[data-scan-phase="scan"] [data-season-frame="scan-idle"]'),
    ).toBeVisible();
    await enterCode(page);
    await expect(page.getByRole("button", { name: "Check-in" })).toBeVisible();
    await expect(page.locator('[data-season-frame="scan-idle"]')).toBeHidden();
    await context.close();
  });
});

test.describe("TC-1604 TC-1605 TC-1606 check-in thành công", () => {
  test("SITE_FX: câu chúc aria-hidden, bung ≤ 1,0 s, hoàn tác không phát lại", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(
      browser,
      setup("staff", "SITE_FX", { reducedMotion: false }),
    );
    await mockScan(page);
    await page.goto("/staff/scan");
    await settle(page);
    await enterCode(page);
    await page.getByRole("button", { name: "Check-in" }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeVisible();
    const wish = page.getByText("Chúc khách năm mới vui khoẻ");
    await expect(wish).toBeVisible();
    await expect(wish).toHaveAttribute("aria-hidden", "true");
    const anim = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => (a.effect as KeyframeEffect | null)?.pseudoElement === "::before")
        .map((a) => a.effect?.getComputedTiming()),
    );
    expect(anim.length).toBeGreaterThan(0);
    for (const t of anim) {
      expect(t?.iterations).toBe(1);
      expect(Number(t?.endTime)).toBeLessThanOrEqual(1000);
    }
    await expect(page.getByRole("button", { name: "Quét tiếp" })).toBeFocused();
    await page.getByRole("button", { name: "Hoàn tác" }).click();
    await expect(page.getByRole("heading", { name: "Đã check-in" })).toBeHidden();
    await expect(wish).toHaveCount(0);
    await context.close();
  });

  test("TC-1605 SITE và giảm chuyển động: tĩnh", async ({ browser }) => {
    for (const scope of ["SITE", "SITE_FX"] as const) {
      const { page, context } = await openSeasonPage(browser, setup("staff", scope));
      await mockScan(page);
      await page.goto("/staff/scan");
      await enterCode(page);
      await page.getByRole("button", { name: "Check-in" }).click();
      await expect(page.getByText("Chúc khách năm mới vui khoẻ")).toBeVisible();
      const running = await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => (a.effect as KeyframeEffect | null)?.pseudoElement === "::before")
            .filter((a) => a.playState === "running").length,
      );
      expect(running).toBe(0);
      await context.close();
    }
  });
});

test("TC-1607 thẻ lỗi không có trang trí Tết", async ({ browser }) => {
  const { page, context } = await openSeasonPage(browser, setup("staff", "SITE_FX"));
  await mockScan(page, { status: 400, code: "INVALID_CHECK_IN_CODE" });
  await page.goto("/staff/scan");
  await enterCode(page);
  await expect(page.getByText("Mã không hợp lệ").first()).toBeVisible();
  await expect(page.getByText("Chúc khách năm mới vui khoẻ")).toHaveCount(0);
  await expect(page.locator('[data-season-frame="scan-success"]')).toHaveCount(0);
  await context.close();
});

test("TC-1608 ngoài mùa / TOGGLE: màn quét y như trước, không tải hình tet", async ({
  browser,
}) => {
  for (const seasons of [[tetConfig("ON", "TOGGLE")], [tetConfig("OFF", "SITE_FX")]]) {
    const { page, context, requests } = await openSeasonPage(
      browser,
      setup("staff", "SITE", { seasons }),
    );
    await mockScan(page);
    await page.goto("/staff/scan");
    await settle(page);
    expect(requests.filter((p) => p.startsWith("/themes/tet"))).toEqual([]);
    await expect(page.locator('[data-season-frame="scan-idle"]')).toBeHidden();
    await context.close();
  }
});

test.describe("TC-1610 TC-1611 TC-1612 đầu trang hồ sơ", () => {
  for (const role of ["customer", "staff", "admin"] as const) {
    for (const { scope, dark } of COMBOS) {
      test(`${role} ${scope} ${dark ? "Tối" : "Sáng"}`, async ({ browser }) => {
        const { page, context } = await openSeasonPage(browser, setup(role, scope, { dark }));
        await page.goto("/account/profile");
        await settle(page);
        const cover = await page.locator('[data-season-frame="profile-cover"]').boundingBox();
        expect(cover!.width / cover!.height).toBeCloseTo(3, 1);
        const avatar = await page
          .locator('[data-season-frame="profile-avatar"] [data-slot="user-avatar"]')
          .boundingBox();
        expect([96, 128]).toContain(Math.round(avatar!.width));
        // Viền hoa mai bao ngoài vòng tròn: lớn hơn avatar, tâm trùng
        const ring = await page.locator('[data-season-frame="profile-avatar"]').evaluate((el) => {
          const s = getComputedStyle(el, "::before");
          return { w: parseFloat(s.width), h: parseFloat(s.height) };
        });
        expect(ring.w).toBeGreaterThan(avatar!.width);
        // Avatar 32 px ở header không có khung
        await expect(page.locator('header [data-season-frame="profile-avatar"]')).toHaveCount(0);
        if (role === "customer") {
          const content = await page
            .locator('[data-season-frame="profile-cover"]')
            .evaluate((el) => getComputedStyle(el, "::before").content);
          expect(content).not.toBe("none");
        } else {
          await page.locator("[data-season-inline='couplet'] svg").first().waitFor();
          const svg = await page
            .locator("[data-season-inline='couplet'] svg")
            .first()
            .boundingBox();
          expect(overlaps(box(svg!), box(avatar!))).toBe(false);
        }
        expect(await page.evaluate(noScrollX)).toBe(true);
        await context.close();
      });
    }
  }
});

test("TC-1613 điểm nhấn tab đang chọn; 375px thanh tab cuộn ngang, trang không", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, setup("staff", "SITE"));
  await page.goto("/account/password");
  await settle(page);
  const current = page.locator('[data-season-frame="profile-tabs"] [aria-current="page"]');
  await expect(current).toHaveCount(1);
  expect(await current.evaluate((el) => getComputedStyle(el, "::after").content)).not.toBe("none");
  const list = page.locator('[data-season-frame="profile-tabs"] ul');
  expect(await list.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.evaluate(noScrollX)).toBe(true);
  await context.close();
});

test("TC-1614 phần nội dung tab (mật khẩu, phiên, AI) không trang trí", async ({ browser }) => {
  const { page, context } = await openSeasonPage(browser, setup("staff", "SITE_FX"));
  for (const path of ["/account/password", "/account/sessions", "/account/ai"]) {
    await page.goto(path);
    await settle(page);
    const decorated = await page.evaluate(
      () =>
        [...document.querySelectorAll("main form, main form *, main [data-slot]")].filter((el) =>
          ["::before", "::after"].some((p) => {
            const c = getComputedStyle(el, p);
            return c.content !== "none" && c.backgroundImage.includes("/themes/tet/");
          }),
        ).length,
    );
    expect(decorated, path).toBe(0);
  }
  await context.close();
});

test("TC-1616 Noel 25/12: khu riêng tư không có dấu vết Tết", async ({ browser }) => {
  const { page, context, requests } = await openSeasonPage(browser, {
    role: "staff",
    now: vnTime("2026-12-25T12:00:00"),
    mode: "ON",
    scope: "SITE",
  });
  for (const path of ["/staff/scan", "/account/profile"]) {
    await page.goto(path);
    await settle(page);
  }
  expect(requests.filter((p) => p.startsWith("/themes/tet"))).toEqual([]);
  await expect(page.locator("html")).not.toHaveAttribute("data-season", "tet");
  await context.close();
});

test("TC-1617 CLS = 0 và không cuộn ngang ở /staff/scan, /account/* (375px, Tết SITE_FX)", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, setup("staff", "SITE_FX"));
  await mockScan(page);
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as Array<{
        hadRecentInput: boolean;
        value: number;
      }>)
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  for (const path of ["/staff/scan", "/account/profile", "/account/password"]) {
    await page.goto(path);
    await settle(page);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls), path).toBe(0);
    expect(await page.evaluate(noScrollX), path).toBe(true);
    const decos = await page
      .locator("[data-season-frame]")
      .evaluateAll((els) =>
        els.map(
          (el) =>
            getComputedStyle(el, "::before").pointerEvents +
            getComputedStyle(el, "::after").pointerEvents,
        ),
      );
    for (const d of decos) expect(d).not.toContain("auto");
  }
  await context.close();
});

import { expect, test, type Page } from "@playwright/test";
import {
  boxOf,
  pseudoBox,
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

/** getUserMedia giả bằng canvas.captureStream() (CI không có camera). */
async function stubCamera(page: Page) {
  await page.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    setInterval(() => {
      if (ctx) {
        ctx.fillStyle = "#245";
        ctx.fillRect(0, 0, 640, 480);
      }
    }, 100);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: () => Promise.resolve(canvas.captureStream(10)),
        enumerateDevices: () => Promise.resolve([]),
      },
    });
  });
}

test("TC-1601 góc hoa văn nằm ngoài video; video giữ cỡ và vị trí như ngoài mùa", async ({
  browser,
}) => {
  const measure = async (seasons: unknown[]) => {
    const { page, context } = await openSeasonPage(browser, setup("staff", "SITE_FX", { seasons }));
    await stubCamera(page);
    await mockScan(page);
    await page.goto("/staff/scan");
    await page.locator('[data-season-frame="scan-camera"][data-live]').waitFor();
    await settle(page);
    const rawVideo = await boxOf(page, "video");
    // Dưới 400px Tết thêm 30px đệm dưới đầu trang cho nhãn (design.md); so vị trí theo đáy đầu trang
    const headBottom = (await boxOf(page, '[data-season-frame="scan-head"]'))?.bottom ?? 0;
    const rel = (b: typeof rawVideo) =>
      b && { left: b.left, right: b.right, height: b.bottom - b.top, gap: b.top - headBottom };
    const video = rawVideo;
    const frame = '[data-season-frame="scan-camera"]';
    const corners = [
      await pseudoBox(page, frame, "::before"),
      await pseudoBox(page, frame, "::after"),
    ];
    // Công tắc nằm trong đầu trang (trên phần đệm) nên so thẳng; ô nhập mã nằm dưới nên so theo đáy đầu trang
    const manual = await boxOf(page, "#manual-code");
    const controls = [
      manual && {
        left: manual.left,
        right: manual.right,
        height: manual.bottom - manual.top,
        gap: manual.top - headBottom,
      },
      await boxOf(page, "[role=switch]"),
    ];
    await context.close();
    return { video, relVideo: rel(rawVideo), corners, controls };
  };
  const tet = await measure([tetConfig("ON", "SITE_FX")]);
  const off = await measure([tetConfig("OFF", "SITE_FX")]);
  expect(tet.video).not.toBeNull();
  expect(tet.relVideo).toEqual(off.relVideo);
  expect(tet.controls).toEqual(off.controls);
  for (const c of tet.corners) {
    expect(c).not.toBeNull();
    expect(overlaps(c!, tet.video!)).toBe(false);
  }
  expect(off.corners.every((c) => c === null)).toBe(true);
});

test.describe("TC-1602 nhãn Xuân Đinh Mùi chừa ≥ 8 px ở 340, 375, 399, 400 px", () => {
  for (const width of [340, 375, 399, 400]) {
    for (const dark of [false, true]) {
      test(`${width}px ${dark ? "Tối" : "Sáng"}`, async ({ browser }) => {
        const { page, context } = await openSeasonPage(
          browser,
          setup("staff", "SITE", { dark, width }),
        );
        await mockScan(page);
        await page.goto("/staff/scan");
        await settle(page);
        const head = '[data-season-frame="scan-head"]';
        const tag = await pseudoBox(page, head, "::after");
        expect(tag).not.toBeNull();
        const pad = {
          left: tag!.left - 8,
          right: tag!.right + 8,
          top: tag!.top - 8,
          bottom: tag!.bottom + 8,
        };
        for (const t of await textBoxes(page, head)) expect(overlaps(pad, t)).toBe(false);
        expect(await page.evaluate(noScrollX)).toBe(true);
        await context.close();
      });
    }
  }
});

test.describe("TC-1601 TC-1602 TC-1603 màn quét: khung, dải, dê chờ", () => {
  for (const { scope, dark } of COMBOS) {
    test(`${scope} ${dark ? "Tối" : "Sáng"}`, async ({ browser }) => {
      const { page, context } = await openSeasonPage(browser, setup("staff", scope, { dark }));
      await mockScan(page);
      await page.goto("/staff/scan");
      await settle(page);
      const head = '[data-season-frame="scan-head"]';
      // Nhãn đỏ không đè chữ h1 / mô tả (< 400px nằm dòng riêng dưới mô tả), chừa ≥ 8 px cả hai chiều
      const tag = await pseudoBox(page, head, "::after");
      expect(tag).not.toBeNull();
      const texts = await textBoxes(page, head);
      const pad = {
        left: tag!.left - 8,
        right: tag!.right + 8,
        top: tag!.top - 8,
        bottom: tag!.bottom + 8,
      };
      for (const t of texts) expect(overlaps(pad, t)).toBe(false);
      // Dê chờ ≤ 64 px, ngoài camera và nhóm nút
      const idle = await page.locator('[data-season-frame="scan-idle"]').boundingBox();
      expect(idle).not.toBeNull();
      expect(Math.max(idle!.width, idle!.height)).toBeLessThanOrEqual(64);
      for (const sel of ["#manual-code", "[role=switch]"]) {
        const b = await boxOf(page, sel);
        expect(b, sel).not.toBeNull();
        expect(overlaps(box(idle!), b!), sel).toBe(false);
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
        // Vòng trong của viền (cánh mai) nằm ngoài hình tròn avatar: bán kính vòng cánh − bán kính cánh > bán kính avatar
        expect(ring.w).toBeGreaterThanOrEqual(avatar!.width * 1.4 - 1);
        expect((ring.w / 2) * (68 / 80 - 0.55 * (12.4 / 80))).toBeGreaterThan(avatar!.width / 2);
        // Cánh mai ngoài cùng (bán kính 0,655 cỡ avatar) cách họ tên và email ≥ 8 px
        const cx = avatar!.x + avatar!.width / 2;
        const cy = avatar!.y + avatar!.height / 2;
        const outer = avatar!.width * 0.655;
        for (const sel of ["header p.font-heading", "header p.text-muted-foreground"]) {
          const n = (await boxOf(page, sel))!;
          const dx = Math.max(n.left - cx, 0, cx - n.right);
          const dy = Math.max(n.top - cy, 0, cy - n.bottom);
          expect(Math.hypot(dx, dy) - outer, sel).toBeGreaterThanOrEqual(8);
        }
        // Avatar 32 px ở header không có khung
        const nav = '[data-season-slot="nav"]';
        await expect(page.locator(`${nav} [data-season-frame]`)).toHaveCount(0);
        const small = page.locator(`${nav} [data-slot="user-avatar"]`).first();
        expect(Math.round((await small.boundingBox())!.width)).toBe(32);
        for (const which of ["::before", "::after"]) {
          expect(
            await small.evaluate((el, w) => getComputedStyle(el.parentElement!, w).content, which),
            which,
          ).toMatch(/^(none|normal)$/);
        }
        if (role === "customer") {
          const content = await page
            .locator('[data-season-frame="profile-cover"]')
            .evaluate((el) => getComputedStyle(el, "::before").content);
          expect(content).not.toBe("none");
        } else if ((page.viewportSize()?.width ?? 0) < 480) {
          // Dưới 480 px cuộn câu đối quá nhỏ để đọc: ẩn
          await expect(page.locator("[data-season-inline='couplet']")).toBeHidden();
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

/** Cộng riêng các lần dịch bố cục có nguồn nằm trong phần Tết (khung, chữ, chỗ chèn hình). */
async function installTetClsObserver(page: Page) {
  await page.addInitScript(() => {
    const w = window as Window & { __tetCls?: number; __allCls?: number };
    w.__tetCls = 0;
    w.__allCls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: Array<{ node: Node | null }>;
        };
        if (shift.hadRecentInput) continue;
        w.__allCls = (w.__allCls ?? 0) + shift.value;
        const mine = (shift.sources ?? []).some(
          (src) =>
            src.node instanceof Element &&
            src.node.closest("[data-season-frame], [data-season-part], [data-season-inline]"),
        );
        if (mine) w.__tetCls = (w.__tetCls ?? 0) + shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

test("TC-1617 CLS do phần Tết = 0, không cuộn ngang, trang trí không nhận chuột ở /staff/scan, /account/* (375px, SITE_FX)", async ({
  browser,
}) => {
  const paths = ["/staff/scan", "/account/profile", "/account/password"];
  // Cùng trang, cùng bước, nhưng ngoài mùa: phần Tết không được làm CLS lớn hơn mức nền
  const base: Record<string, number> = {};
  {
    const off = await openSeasonPage(
      browser,
      setup("staff", "SITE_FX", { seasons: [tetConfig("OFF", "SITE_FX")] }),
    );
    await stubCamera(off.page);
    await mockScan(off.page);
    await installTetClsObserver(off.page);
    for (const path of paths) {
      await off.page.goto(path);
      await settle(off.page);
      base[path] =
        (await off.page.evaluate(() => (window as Window & { __allCls?: number }).__allCls)) ?? 0;
    }
    await off.context.close();
  }
  const { page, context } = await openSeasonPage(browser, setup("staff", "SITE_FX"));
  await stubCamera(page);
  await mockScan(page);
  await installTetClsObserver(page);
  for (const path of paths) {
    await page.goto(path);
    await settle(page);
    const cls = await page.evaluate(() => (window as Window & { __allCls?: number }).__allCls);
    expect(cls ?? 0, path).toBeLessThanOrEqual(base[path] + 0.001);
    expect(await page.evaluate(noScrollX), path).toBe(true);
    // Chỉ pseudo có nội dung mới tính (Chrome trả `auto` cho pseudo không có content)
    const bad = await page.locator("[data-season-frame]").evaluateAll((els) =>
      els.flatMap((el) =>
        (["::before", "::after"] as const)
          .map((w) => ({ w, s: getComputedStyle(el, w) }))
          .filter(({ s }) => s.content !== "none" && s.content !== "normal")
          .filter(({ s }) => s.pointerEvents !== "none")
          .map(({ w }) => `${el.getAttribute("data-season-frame")}${w}`),
      ),
    );
    expect(bad, path).toEqual([]);
    if (path === "/staff/scan") {
      const idle = page.locator('[data-season-frame="scan-idle"]');
      expect(await idle.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    }
  }
  await context.close();
});

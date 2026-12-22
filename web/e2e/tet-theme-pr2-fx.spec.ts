import { expect, test, type Page } from "@playwright/test";
import { openVenueFromSearch, pickFirstFreeSlot, pickRecurringStartAllFree } from "./support";
import { html, openSeasonPage, settle, tetConfig, VENUE_SLUG, watchGsap } from "./season-support";
import {
  LIXI_VENUE,
  confirmButton,
  contrastOf,
  fxSetup,
  installClsProbe,
  lixiPhases,
  mockBookingPost,
  mockRecurringPost,
  offSetup,
  openBookingForm,
  pageNow,
  readClsProbe,
  recordLixiPhases,
  rectOf,
} from "./tet-pr2-support";

// Giao diện Tết PR2, hiệu ứng thật (tet-theme, QA bổ sung): TC-1572, 1581, 1582, 1592 (sự kiện), 1593, 1596 (nút
// Mở lì xì), 1648, 1652 (a)(b)(c), 1653. Viết theo docs/features/tet-theme/test-cases.md. KHÔNG chạy cục bộ: chỉ
// chạy ở CI khi mở PR.
// Quy ước (xem tet-theme-fx.spec.ts): KHÔNG dùng page.clock.setFixedTime (GSAP đọc Date.now), KHÔNG dùng
// Date.now / đồng hồ của Playwright để đo thời gian: đo trong trang bằng performance.now() (MutationObserver).

const LIXI = "[data-tet-lixi]";
const openedButton = (page: Page) => page.getByRole("button", { name: "Đã mở lì xì" });
const sessionKeys = (page: Page) =>
  page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("sfc-tet-lixi:")));

/** Tới màn thành công của đặt sân một lần (POST được mô phỏng). */
async function bookOnce(
  page: Page,
  state = { id: 987654, mode: "created" as "created" | "already" },
) {
  await mockBookingPost(page, state);
  await openBookingForm(page);
  await confirmButton(page).click();
}

// ---------------------------------------------------------------------------------------------
test("TC-1581 đặt định kỳ 4 tuần: cùng hiệu ứng lì xì một lần, thiệp bọc <dl> tóm tắt chuỗi, danh sách buổi nằm dưới", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await mockRecurringPost(page);
  await openVenueFromSearch(page, LIXI_VENUE);
  await pickFirstFreeSlot(page, 10);
  await page.getByRole("radio", { name: "Định kỳ hằng tuần" }).click();
  await page.getByLabel("Số tuần").selectOption({ label: "4 tuần" });
  await pickRecurringStartAllFree(page, 4);
  await page.getByRole("button", { name: "Xác nhận đặt 4 buổi" }).click();
  await expect(page.getByRole("heading", { name: "Đặt chuỗi định kỳ thành công" })).toBeVisible();
  // Thiệp bọc đúng <dl> tóm tắt (một bản), có nút Mở lì xì, pháo hoa canvas, bao + nắp
  await expect(page.locator(`${LIXI} dl`)).toHaveCount(1);
  await expect(page.locator(`${LIXI} dl`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở lì xì" })).toBeVisible();
  await expect(page.locator("canvas[data-tet-fw='success']")).toHaveCount(1);
  await expect(page.locator("[data-season-deco='tet-lixi-bag']")).toBeVisible();
  await expect(page.locator("[data-season-deco='tet-lixi-lid']")).toBeVisible();
  // Danh sách buổi nằm dưới thiệp như cũ (ngoài khối lì xì), đủ 4 buổi
  await expect(page.locator(`${LIXI} ol`)).toHaveCount(0);
  const sessions = page.locator("ol li").filter({ hasText: /^Buổi \d · / });
  await expect(sessions).toHaveCount(4);
  const card = await rectOf(page.locator("[data-tet-card]"));
  const list = await rectOf(sessions.first());
  expect(list.top, "danh sách buổi nằm dưới thiệp").toBeGreaterThanOrEqual(card.bottom - 1);
  // Chạy một lần: sau khi mở, khoá theo chuỗi được ghi đúng một lần
  await expect(openedButton(page)).toBeVisible({ timeout: 12_000 });
  expect(await sessionKeys(page)).toEqual(["sfc-tet-lixi:sfc-confetti:series:555001"]);
  await context.close();
});

test("TC-1582 lì xì chạy một lần mỗi đơn: F5 / quay lại không chạy lại, already hiện thiệp mở sẵn, đơn khác chưa chạy vẫn chạy", async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { page, context } = await openSeasonPage(browser, fxSetup());
  const state = { id: 987654, mode: "created" as "created" | "already" };
  await mockBookingPost(page, state);
  const book = async () => {
    await openBookingForm(page);
    await confirmButton(page).click();
  };
  // 1. đơn mới chạy hiệu ứng, bấm mở cho nhanh, khoá được ghi
  await book();
  await page.getByRole("button", { name: "Mở lì xì" }).click();
  await expect(openedButton(page)).toBeVisible();
  expect(await sessionKeys(page)).toEqual(["sfc-tet-lixi:sfc-confetti:booking:987654"]);
  // 2. F5 rồi tới lại màn thành công cùng tab (cùng đơn): thiệp mở sẵn, không nút chờ, không pháo hoa
  await page.reload();
  await book();
  await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
  await expect(page.locator(`${LIXI} dl`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở lì xì" })).toHaveCount(0);
  await expect(page.locator("canvas[data-tet-fw]")).toHaveCount(0);
  await expect(page.locator(LIXI)).toHaveAttribute("data-tet-phase", "static");
  expect(await sessionKeys(page)).toEqual(["sfc-tet-lixi:sfc-confetti:booking:987654"]);
  // 3. API trả already (409 ALREADY_BOOKED, đơn khác): thiệp mở sẵn, không ghi khoá mới
  state.id = 987655;
  state.mode = "already";
  await page.reload();
  await book();
  await expect(page.getByRole("heading", { name: "Bạn đã đặt khung giờ này rồi" })).toBeVisible();
  await expect(page.locator(`${LIXI} dl`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Mở lì xì" })).toHaveCount(0);
  await expect(page.locator("canvas[data-tet-fw]")).toHaveCount(0);
  expect(await sessionKeys(page)).toEqual(["sfc-tet-lixi:sfc-confetti:booking:987654"]);
  // 4. đơn khác chưa chạy: vẫn chạy lần đầu, ghi khoá thứ hai
  state.id = 987656;
  state.mode = "created";
  await page.reload();
  await book();
  await expect(page.getByRole("button", { name: "Mở lì xì" })).toBeVisible();
  await expect(page.locator("canvas[data-tet-fw='success']")).toHaveCount(1);
  await page.getByRole("button", { name: "Mở lì xì" }).click();
  await expect(openedButton(page)).toBeVisible();
  expect((await sessionKeys(page)).sort()).toEqual([
    "sfc-tet-lixi:sfc-confetti:booking:987654",
    "sfc-tet-lixi:sfc-confetti:booking:987656",
  ]);
  // (Nửa sau của TC-1582: đơn đặt lúc SITE / giảm chuyển động không ghi khoá, đã kiểm ở TC-1584 (a)(b)
  // trong tet-theme-public.spec.ts.)
  await context.close();
});

// ---------------------------------------------------------------------------------------------
test("TC-1652 (a) không bấm: tự mở sau 7 s (± 250 ms, đo trong trang)", async ({ browser }) => {
  test.setTimeout(60_000);
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await recordLixiPhases(page);
  await bookOnce(page);
  await expect
    .poll(async () => (await lixiPhases(page)).some((p) => p.p === "open"), {
      timeout: 14_000,
      intervals: [250],
    })
    .toBe(true);
  const phases = await lixiPhases(page);
  const wait = phases.find((p) => p.p === "wait");
  const open = phases.find((p) => p.p === "open");
  expect(wait, "có giai đoạn chờ mở").toBeDefined();
  const ms = open!.t - wait!.t;
  expect(ms, `tự mở sau ${Math.round(ms)} ms`).toBeGreaterThan(6750);
  expect(ms, `tự mở sau ${Math.round(ms)} ms`).toBeLessThan(7250);
  await context.close();
});

test("TC-1652 (b) bấm ở ~1 s: mở ngay, không mở lần hai khi hết 7 s", async ({ browser }) => {
  test.setTimeout(60_000);
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await recordLixiPhases(page);
  await bookOnce(page);
  await expect
    .poll(async () => (await lixiPhases(page)).some((p) => p.p === "wait"), { intervals: [100] })
    .toBe(true);
  const wait = (await lixiPhases(page)).find((p) => p.p === "wait")!;
  await page.waitForFunction((t) => performance.now() - t >= 1000, wait.t);
  const clickedAt = await pageNow(page);
  await page.getByRole("button", { name: "Mở lì xì" }).click();
  await expect
    .poll(async () => (await lixiPhases(page)).some((p) => p.p === "open"), { intervals: [50] })
    .toBe(true);
  const open = (await lixiPhases(page)).find((p) => p.p === "open")!;
  expect(open.t - clickedAt, "mở ngay khi bấm").toBeLessThan(400);
  // Chạy qua mốc 7 s (rồi dư thêm 1,5 s): không có lần đổi giai đoạn nào nữa
  await page.waitForFunction((t) => performance.now() - t >= 8500, wait.t, { timeout: 15_000 });
  const phases = (await lixiPhases(page)).map((p) => p.p);
  expect(
    phases.filter((p) => p === "open"),
    "chỉ một lần mở",
  ).toHaveLength(1);
  expect(phases[phases.length - 1]).toBe("open");
  await expect(openedButton(page)).toBeVisible();
  expect(await sessionKeys(page)).toEqual(["sfc-tet-lixi:sfc-confetti:booking:987654"]);
  await context.close();
});

test("TC-1652 (c) tự mở không cướp focus: focus ở 'Xem đơn của tôi' giữ nguyên", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { page, context } = await openSeasonPage(browser, fxSetup());
  await recordLixiPhases(page);
  await bookOnce(page);
  const link = page.getByRole("link", { name: "Xem đơn của tôi" });
  await expect
    .poll(async () => (await lixiPhases(page)).some((p) => p.p === "wait"), { intervals: [100] })
    .toBe(true);
  await link.focus();
  await expect(link).toBeFocused();
  await expect
    .poll(async () => (await lixiPhases(page)).some((p) => p.p === "open"), {
      timeout: 14_000,
      intervals: [250],
    })
    .toBe(true);
  await page.waitForTimeout(1500); // hoạt cảnh mở chạy xong (1,05 s)
  await expect(link, "tự mở không cướp focus").toBeFocused();
  expect(
    await page.evaluate(() => document.activeElement?.closest("[data-tet-lixi]") === null),
    "focus không bị chuyển vào khối lì xì",
  ).toBe(true);
  await context.close();
});

// ---------------------------------------------------------------------------------------------
for (const action of ["Xem đơn của tôi", "Đặt thêm sân"] as const) {
  test(`TC-1653 thông tin đơn đọc được ngay trong lúc bao rơi, một bản duy nhất; "${action}" bấm được ngay`, async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const { page, context } = await openSeasonPage(browser, fxSetup());
    await recordLixiPhases(page);
    await bookOnce(page);
    await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    // Còn trong bao (chưa mở): đọc được ngay
    expect(
      (await lixiPhases(page)).some((p) => p.p === "open"),
      "chưa mở",
    ).toBe(false);
    const snapshot = await page.locator(LIXI).ariaSnapshot();
    expect(snapshot, "cây trợ năng có tên cụm sân").toContain(LIXI_VENUE);
    expect(snapshot, "cây trợ năng có nhãn Tổng").toContain("Tổng");
    const readable = await page.locator(`${LIXI} dl`).evaluate((dl) => {
      const bad: string[] = [];
      for (let n: Element | null = dl; n && n !== document.body; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (n.getAttribute("aria-hidden") === "true") bad.push("aria-hidden");
        if (s.visibility === "hidden") bad.push("visibility: hidden");
        if (s.display === "none") bad.push("display: none");
      }
      return bad;
    });
    expect(readable, "dl không bị ẩn khỏi trình đọc").toEqual([]);
    // Một bản duy nhất trong DOM (không chép lần hai)
    await expect(page.getByText("Sân 1 · Pickleball", { exact: true })).toHaveCount(1);
    await expect(page.locator("dt", { hasText: /^Tổng$/ })).toHaveCount(1);
    await expect(page.locator(`${LIXI} [role='status']`)).toHaveCount(1);
    await expect(page.locator("[aria-live]").filter({ hasText: /Đặt sân thành công/ })).toHaveCount(
      0,
    );
    // Nút Mở lì xì: chữ #1a1210 trên vàng kim đủ tương phản (TC-1596)
    expect(
      await contrastOf(page.getByRole("button", { name: "Mở lì xì" })),
      "nút Mở lì xì",
    ).toBeGreaterThanOrEqual(4.5);
    // Hai nút hành động bấm được ngay, không chờ mở lì xì
    const control =
      action === "Xem đơn của tôi"
        ? page.getByRole("link", { name: action })
        : page.getByRole("button", { name: action });
    await expect(control).not.toHaveAttribute("aria-disabled", "true");
    await control.click();
    if (action === "Xem đơn của tôi") {
      await expect(page).toHaveURL(/\/account\/bookings/);
    } else {
      await expect(page.getByRole("heading", { name: "Đặt sân thành công" })).toHaveCount(0);
    }
    await context.close();
  });
}

// ---------------------------------------------------------------------------------------------
// TC-1648: triện "Xuân" khi đang tải
test.describe("TC-1648 đang tải: triện Xuân (chỉ CSS)", () => {
  const variants = [
    { name: "SITE_FX", scope: "SITE_FX", reducedMotion: false, dark: false, animated: true },
    { name: "SITE_FX Tối", scope: "SITE_FX", reducedMotion: false, dark: true, animated: true },
    { name: "SITE", scope: "SITE", reducedMotion: false, dark: false, animated: false },
    {
      name: "SITE_FX giảm chuyển động",
      scope: "SITE_FX",
      reducedMotion: true,
      dark: false,
      animated: false,
    },
  ] as const;
  for (const v of variants) {
    test(v.name, async ({ browser }) => {
      test.setTimeout(60_000);
      const { page, context } = await openSeasonPage(browser, {
        seasons: [tetConfig("ON", v.scope)],
        role: "customer",
        reducedMotion: v.reducedMotion,
        dark: v.dark,
        width: 1280,
        height: 900,
      });
      const gsap = watchGsap(page);
      await page.goto("/account");
      await settle(page);
      // Làm chậm lần điều hướng phía client sang /account/bookings để loading.tsx hiện đủ lâu
      await page.route(/\/account\/bookings/, async (route) => {
        const h = route.request().headers();
        if (h["rsc"] && !h["next-router-prefetch"]) await new Promise((r) => setTimeout(r, 3000));
        await route.continue();
      });
      await page.locator('a[href="/account/bookings"]').first().click();
      const deco = page.locator('[data-season-deco="tet-loading"]');
      await expect(deco).toBeVisible({ timeout: 5000 });
      const info = await deco.evaluate((el) => {
        const before = getComputedStyle(el, "::before").backgroundImage;
        const after = getComputedStyle(el, "::after").backgroundImage;
        const names = document
          .getAnimations()
          .filter((a) => (a.effect as KeyframeEffect | null)?.target === el)
          .map((a) => (a as CSSAnimation).animationName);
        const r = el.getBoundingClientRect();
        return {
          before,
          after,
          names,
          w: r.width,
          h: r.height,
          hidden: el.getAttribute("aria-hidden"),
        };
      });
      expect(info.w).toBeCloseTo(56, 0);
      expect(info.h).toBeCloseTo(56, 0);
      expect(info.hidden, "triện không để trình đọc đọc").toBe("true");
      expect(info.before, "vòng chữ năm").toContain("trien-vong");
      expect(info.after, "chữ Xuân").toContain("trien-chu");
      expect(`${info.before} ${info.after}`, "không dùng Dê").not.toMatch(/\/de-/);
      if (v.animated) {
        expect(info.names, "xoay chậm + sáng mờ").toEqual(
          expect.arrayContaining(["tet-xoay", "tet-nhip"]),
        );
      } else {
        expect(info.names, "đứng yên").toEqual([]);
      }
      // Trình đọc vẫn nghe thông báo đang tải như hiện tại
      await expect(
        page.getByRole("status").filter({ hasText: "Đang tải danh sách đơn" }),
      ).toHaveCount(1);
      // Tải xong thì triện tự hết
      await expect(deco).toHaveCount(0, { timeout: 10_000 });
      expect(await gsap.loaded(), "không GSAP").toBe(false);
      await context.close();
    });
  }
});

// ---------------------------------------------------------------------------------------------
test("TC-1572 khung xem ảnh phóng to nằm trên lớp Tết: không mai, câu đối, cánh rơi, lề bên trong; z-index đúng", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { page, context } = await openSeasonPage(
    browser,
    fxSetup({ role: undefined, dark: true, width: 1440, height: 900 }),
  );
  await page.goto(`/venues/${VENUE_SLUG}`);
  // Câu đối viết bằng CSS (B-7) nên trang chi tiết không còn cờ data-tet-fx; chờ câu đối và lề đã chèn
  await page.locator("[data-season-inline='couplet'][data-ready]").first().waitFor();
  await page.locator("[data-season-inline='margin'][data-ready]").first().waitFor();
  await page
    .getByRole("button", { name: /^Xem ảnh lớn:/ })
    .first()
    .click();
  const lightbox = page.locator("[data-lightbox]");
  await expect(lightbox).toBeVisible();
  for (let i = 0; i < 3; i += 1) {
    const inner = await lightbox.evaluate((root) => {
      const found = root.querySelectorAll(
        "[data-season-inline], [data-season-deco], canvas[data-tet-fw], .roi, [data-season-snow]",
      );
      const r = root.getBoundingClientRect();
      const points: Array<[number, number]> = [
        [r.left + 24, r.top + 24],
        [r.right - 24, r.top + 24],
        [r.left + 24, r.bottom - 24],
        [r.right - 24, r.bottom - 24],
        [(r.left + r.right) / 2, (r.top + r.bottom) / 2],
      ];
      const covered = points.filter(([x, y]) => {
        const top = document.elementsFromPoint(x, y)[0];
        return !(top && (top === root || root.contains(top)));
      });
      return { inner: found.length, covered: covered.length };
    });
    expect(inner.inner, "không phần tử Tết nào bên trong khung xem").toBe(0);
    expect(inner.covered, "khung xem nằm trên cánh rơi, lề và câu đối").toBe(0);
    await page.waitForTimeout(400); // lấy mẫu qua vài nhịp cánh đào rơi
  }
  await context.close();
});

// ---------------------------------------------------------------------------------------------
test("TC-1592 (sự kiện) CLS quanh GSAP tải xong, đổi Sáng ↔ Tối, lề, SVG Hero chèn: Tết không gây dịch chỗ", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const run = async (setup: Parameters<typeof openSeasonPage>[1], fx: boolean) => {
    const { page, context } = await openSeasonPage(browser, setup);
    await installClsProbe(page);
    await page.goto("/");
    await settle(page);
    if (fx) await expect(html(page)).toHaveAttribute("data-tet-fx", "ready");
    await page.waitForTimeout(2500); // Hero, lề, hình trễ đã chèn
    const toggle = page.getByRole("switch", { name: "Giao diện tối" });
    await toggle.click();
    await page.waitForTimeout(1500);
    await toggle.click();
    await page.waitForTimeout(1500);
    const result = await readClsProbe(page);
    await context.close();
    return result;
  };
  const off = await run(
    offSetup({
      reducedMotion: false,
      role: undefined,
      dark: true,
      width: 1440,
      height: 900,
      now: undefined,
    }),
    false,
  );
  const on = await run(fxSetup({ role: undefined, dark: true, width: 1440, height: 900 }), true);
  expect(on.tetShifts, "lần dịch có nguồn là phần tử Tết").toEqual([]);
  expect(on.cls - off.cls, "CLS Tết so với ngoài mùa (sai số nền 0,005)").toBeLessThanOrEqual(
    0.005,
  );
});

test("TC-1592 (sự kiện) CLS khi mở lì xì: thiệp, bao, nút không làm trang dịch chỗ", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const flow = async (setup: Parameters<typeof openSeasonPage>[1], fx: boolean) => {
    const { page, context } = await openSeasonPage(browser, setup);
    await installClsProbe(page);
    await mockBookingPost(page, { id: 987654, mode: "created" });
    await openBookingForm(page);
    await confirmButton(page).click();
    await expect(page.getByRole("heading", { name: /Đặt sân thành công/ })).toBeVisible();
    if (fx) {
      await page.getByRole("button", { name: "Mở lì xì" }).click();
      await expect(openedButton(page)).toBeVisible();
    }
    await page.waitForTimeout(1500);
    const result = await readClsProbe(page);
    await context.close();
    return result;
  };
  const off = await flow(
    offSetup({ reducedMotion: false, role: "customer", now: undefined }),
    false,
  );
  const on = await flow(fxSetup(), true);
  expect(on.tetShifts, "lần dịch có nguồn là lì xì").toEqual([]);
  expect(on.cls - off.cls, "CLS Tết so với ngoài mùa (sai số nền 0,005)").toBeLessThanOrEqual(
    0.005,
  );
});

// ---------------------------------------------------------------------------------------------
// TC-1593: ngân sách dung lượng (encodedBodySize = byte truyền, đã nén)
test.describe("TC-1593 ngân sách hình Tết", () => {
  const cases = [
    { path: "/", dark: true, width: 1440 },
    { path: "/", dark: false, width: 1440 },
    { path: "/", dark: true, width: 375 },
    { path: `/venues/${VENUE_SLUG}`, dark: true, width: 1440 },
    { path: `/venues/${VENUE_SLUG}`, dark: false, width: 375 },
  ];
  for (const c of cases) {
    test(`${c.path} ${c.dark ? "Tối" : "Sáng"} ${c.width}px`, async ({ browser }) => {
      test.setTimeout(60_000);
      const { page, context } = await openSeasonPage(
        browser,
        fxSetup({ role: undefined, dark: c.dark, width: c.width, height: 900 }),
      );
      const gsapUrls: string[] = [];
      const pending: Promise<void>[] = [];
      page.on("response", (response) => {
        if (!/\/_next\/static\/chunks\/.*\.js(\?|$)/.test(response.url())) return;
        pending.push(
          response
            .text()
            .then((t) => {
              if (t.includes("GreenSock")) gsapUrls.push(response.url());
            })
            .catch(() => undefined),
        );
      });
      await page.goto(c.path);
      if (c.path === "/") {
        await expect(html(page)).toHaveAttribute("data-tet-fx", "ready");
        await page.locator("[data-season-inline='hero'][data-ready]").waitFor();
      } else {
        await page.locator("[data-season-inline='couplet'][data-ready]").first().waitFor();
      }
      await settle(page);
      await page.waitForTimeout(1500);
      await Promise.all(pending);
      const entries = await page.evaluate(() =>
        (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).map((e) => ({
          url: e.name,
          bytes: e.encodedBodySize,
        })),
      );
      const tet = entries.filter((e) => e.url.includes("/themes/tet/"));
      const kb = (n: number) => n / 1024;
      const sum = (list: typeof tet) => list.reduce((acc, e) => acc + e.bytes, 0);
      const listing = tet
        .map((e) => `${e.url.split("/").pop()} ${kb(e.bytes).toFixed(1)}KB`)
        .join(", ");
      // Hero của CHẾ ĐỘ ĐANG DÙNG (ngân sách tính theo từng chế độ): cảnh + nhân vật + pháo hoa; cảnh chế độ còn lại tính riêng ở dưới
      const mode = c.dark ? "hero-toi" : "hero-sang";
      const hero = tet.filter(
        (e) => e.url.includes(mode) || /\/de-(chap|canh|om)|lan-mua|phao-hoa/.test(e.url),
      );
      expect(kb(sum(hero)), `Hero ≤ 40 KB: ${listing}`).toBeLessThanOrEqual(40);
      expect(kb(sum(tet)), `tổng hình Tết ≤ 80 KB: ${listing}`).toBeLessThanOrEqual(80);
      // Chỉ tải cảnh của chế độ đang dùng, không tải trước chế độ còn lại
      const other = c.dark ? "hero-sang" : "hero-toi";
      expect(
        tet.some((e) => e.url.includes(other)),
        `không tải trước ${other}`,
      ).toBe(false);
      // Câu đối: đúng 2 file đang dùng (1 ở 375), không tải cả 12
      const cuon = new Set(tet.filter((e) => e.url.includes("/cuon-")).map((e) => e.url));
      const expected = c.path === "/" ? 0 : c.width === 375 ? 1 : 2;
      expect(cuon.size, `số cuộn câu đối đã tải: ${[...cuon].join(", ")}`).toBe(expected);
      // GSAP ≤ 50 KB, không tính vào ngân sách hình
      if (c.path === "/") expect(gsapUrls.length, "có tải GSAP").toBeGreaterThan(0);
      const gsapBytes = entries
        .filter((e) => gsapUrls.includes(e.url))
        .reduce((a, e) => a + e.bytes, 0);
      expect(kb(gsapBytes), "GSAP ≤ 50 KB").toBeLessThanOrEqual(50);
      await context.close();
    });
  }
});

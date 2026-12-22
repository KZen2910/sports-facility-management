import { expect, test, type Locator, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import { LB, photoButtons } from "./venue-lightbox-support";
import {
  html,
  noScrollX,
  noelConfig,
  openSeasonPage,
  settle,
  tetConfig,
  vnTime,
  VENUE_SLUG,
  watchGsap,
} from "./season-support";
import {
  COMBOS,
  CHECK_IN_CODE,
  IN_SEASON,
  QR_CARD,
  QR_IMG,
  confirmButton,
  contrastOf,
  decodeViewport,
  inside,
  installClsProbe,
  mockBookingPost,
  mockMyBookings,
  offSetup,
  openBookingForm,
  openQrDialog,
  overlapsShrunk,
  pixelAt,
  pseudoRect,
  readClsProbe,
  rectOf,
  tetSetup,
  venueSlugsByCover,
  visibleRect,
} from "./tet-pr2-support";

// Giao diện Tết PR2, hình tĩnh và đo đạc (tet-theme, QA bổ sung): TC-1569..1574, 1577, 1579, 1588..1590, 1592
// (CLS trang tĩnh), 1596, 1650, 1655, 1656. Viết theo docs/features/tet-theme/test-cases.md. KHÔNG chạy cục bộ:
// chỉ chạy ở CI khi mở PR. Mặc định page.clock = 05/02/2027 12:00 giờ VN (năm Đinh Mùi) và reducedMotion
// (đo hình học, không cần GSAP). Hiệu ứng và lì xì có chuyển động nằm ở tet-theme-pr2-fx.spec.ts.

const lateReady = (page: Page) =>
  page.locator("html[data-season-late]").waitFor({ state: "attached" });

// ---------------------------------------------------------------------------------------------
// TC-1569: cành hoa trên thẻ cụm sân
test.describe("TC-1569 cành hoa trên thẻ cụm sân ở / và /venues (8 tổ hợp)", () => {
  for (const path of ["/", "/venues"]) {
    test(path, async ({ browser }) => {
      test.setTimeout(240_000);
      // Kích thước thẻ / lưới khi TẮT Tết (đối chứng), theo (khổ, giao diện)
      const baseline = new Map<string, { card: [number, number]; grid: [number, number] }>();
      for (const c of COMBOS) {
        const key = `${c.width}-${c.dark}`;
        const label = `${path} ${c.label}`;
        if (!baseline.has(key)) {
          const off = await openSeasonPage(
            browser,
            offSetup({ dark: c.dark, width: c.width, height: 900 }),
          );
          await off.page.goto(path);
          await settle(off.page);
          const card = await rectOf(off.page.locator('[data-season-slot="venue-card"]'));
          const grid = await rectOf(off.page.locator('[data-season-slot="venue-grid"]'));
          baseline.set(key, {
            card: [card.right - card.left, card.bottom - card.top],
            grid: [grid.right - grid.left, grid.bottom - grid.top],
          });
          await off.context.close();
        }
        const { page, context } = await openSeasonPage(
          browser,
          tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900 }),
        );
        await page.goto(path);
        await settle(page);
        await lateReady(page);
        const cards = page.locator('[data-season-slot="venue-card"]');
        expect(await cards.count(), label).toBeGreaterThan(0);
        for (let i = 0; i < Math.min(3, await cards.count()); i += 1) {
          const card = cards.nth(i);
          const cover = card.locator('[data-season-slot="venue-cover"]');
          await expect
            .poll(async () => (await pseudoRect(cover, "::after"))?.opacity ?? 0, {
              message: `${label} thẻ ${i}: cành hoa hiện sau load + rảnh`,
            })
            .toBe(1);
          const flower = (await pseudoRect(cover, "::after"))!;
          expect(flower.backgroundImage, `${label}: mai Sáng / đào Tối`).toContain(
            c.dark ? "canh-dao-goc" : "canh-mai-goc",
          );
          const frame = await rectOf(cover);
          expect(inside(flower, frame), `${label} thẻ ${i}: cành hoa trong khung ảnh`).toBe(true);
          const article = await rectOf(card.locator("article"));
          expect(inside(flower, article), `${label} thẻ ${i}: cành hoa trong thẻ`).toBe(true);
          for (const [name, selector] of [
            ["chip môn", '[aria-label="Môn"]'],
            ["nhãn còn sân trống", "[data-tonight]"],
            ["tên", "h3"],
            ["giá", "[data-venue-price]"],
          ] as const) {
            const other = await visibleRect(card.locator(selector));
            if (other)
              expect(overlapsShrunk(flower, other), `${label} thẻ ${i}: cành hoa đè ${name}`).toBe(
                false,
              );
          }
        }
        // Không câu đối ở trang danh sách
        await expect(page.locator("[data-season-inline='couplet']")).toHaveCount(0);
        // Hộp thẻ và lưới không đổi so với ngoài mùa
        const base = baseline.get(key)!;
        const card = await rectOf(cards.first());
        const grid = await rectOf(page.locator('[data-season-slot="venue-grid"]'));
        expect(card.right - card.left, `${label}: bề rộng thẻ`).toBeCloseTo(base.card[0], 0);
        expect(card.bottom - card.top, `${label}: chiều cao thẻ`).toBeCloseTo(base.card[1], 0);
        expect(grid.right - grid.left, `${label}: bề rộng lưới`).toBeCloseTo(base.grid[0], 0);
        expect(grid.bottom - grid.top, `${label}: chiều cao lưới`).toBeCloseTo(base.grid[1], 0);
        // Vòng focus của thẻ thấy đủ: thẻ có ring khi focus, cành hoa nằm trong thẻ (không che bóng ngoài)
        await page.keyboard.press("Tab");
        await cards.first().locator("h3 a").focus();
        const ring = await cards
          .first()
          .locator("article")
          .evaluate((el) => getComputedStyle(el).boxShadow);
        expect(ring, `${label}: thẻ có vòng focus`).not.toBe("none");
        expect(await page.evaluate(noScrollX), `${label}: không cuộn ngang`).toBe(true);
        await context.close();
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// TC-1570, TC-1571: ảnh bìa và câu đối ở /venues/[slug]
for (const kind of ["photo", "illustration"] as const) {
  test(`TC-1570 ảnh bìa ${kind === "photo" ? "ảnh thật" : "minh hoạ SVG"}: cành hoa + một cuộn câu đối mỗi bên, không đè chữ / nút (8 tổ hợp)`, async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);
    const slugs = await venueSlugsByCover(request);
    const slug = kind === "photo" ? slugs.photo : slugs.illustration;
    test.skip(!slug, "dữ liệu mẫu không có cụm sân không ảnh bìa: chưa phủ biến thể minh hoạ SVG");
    for (const c of COMBOS) {
      const label = `${kind} ${c.label}`;
      const { page, context } = await openSeasonPage(
        browser,
        tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900 }),
      );
      await page.goto(`/venues/${slug}`);
      await settle(page);
      await lateReady(page);
      const cover = page.locator('[data-season-slot="venue-hero-cover"]');
      const left = page.locator("svg.tet-cd-l");
      await left.waitFor({ state: "attached" });
      await expect
        .poll(async () => (await pseudoRect(cover, "::after"))?.opacity ?? 0, {
          message: `${label}: cành hoa hiện`,
        })
        .toBe(1);
      const frame = await rectOf(cover);
      const flower = (await pseudoRect(cover, "::after"))!;
      expect(inside(flower, frame), `${label}: cành hoa trong khung`).toBe(true);
      const scrolls = [{ name: "cuộn trái", box: await rectOf(left) }];
      // 375px chỉ có cuộn trái; từ 1280px có đủ hai cuộn
      const right = page.locator("svg.tet-cd-r");
      if (c.width === 375) {
        await expect(right, `${label}: chỉ cuộn trái`).toHaveCount(0);
      } else {
        await expect(right, `${label}: có cuộn phải`).toHaveCount(1);
        scrolls.push({ name: "cuộn phải", box: await rectOf(right) });
      }
      // Giấy đỏ chữ vàng (câu chúc Tết): hình là đường nét, không phải chữ thể thao
      expect(
        await left.evaluate((el) => el.outerHTML.includes("#C8102E")),
        `${label}: giấy đỏ`,
      ).toBe(true);
      expect(
        await left.evaluate((el) => el.outerHTML.includes("#F5C518")),
        `${label}: chữ vàng`,
      ).toBe(true);
      expect(
        (await left.evaluate((el) => el.textContent ?? "")).toLowerCase(),
        `${label}: không chữ thể thao`,
      ).not.toMatch(/pickleball|bóng|cầu lông|sân/);
      const obstacles: Array<[string, string]> = [
        ["h1", "h1"],
        ["breadcrumb", 'nav[aria-label="Breadcrumb"]'],
        ["bộ ảnh nhỏ", 'ul[aria-label="Bộ ảnh cụm sân"]'],
        ["nút phóng to", '[data-season-slot="venue-hero-cover"] button span[aria-hidden]'],
      ];
      for (const scroll of scrolls) {
        expect(inside(scroll.box, frame), `${label}: ${scroll.name} trong khung`).toBe(true);
        for (const [name, selector] of obstacles) {
          const other = await visibleRect(page.locator(selector));
          if (other)
            expect(overlapsShrunk(scroll.box, other), `${label}: ${scroll.name} đè ${name}`).toBe(
              false,
            );
        }
      }
      for (const [name, selector] of obstacles) {
        const other = await visibleRect(page.locator(selector));
        if (other)
          expect(overlapsShrunk(flower, other), `${label}: cành hoa đè ${name}`).toBe(false);
      }
      expect(await page.evaluate(noScrollX), `${label}: không cuộn ngang`).toBe(true);
      await context.close();
    }
  });
}

test("TC-1571 bấm xuyên câu đối mở khung xem ảnh; vòng focus vẽ đè lên cành hoa (Sáng và Tối)", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  for (const dark of [false, true]) {
    const label = dark ? "Tối" : "Sáng";
    const { page, context } = await openSeasonPage(
      browser,
      tetSetup("SITE", { dark, width: 1280, height: 900 }),
    );
    await page.goto(`/venues/${VENUE_SLUG}`);
    await settle(page);
    await lateReady(page);
    const left = page.locator("svg.tet-cd-l");
    await left.waitFor({ state: "attached" });
    // Trang trí không chặn chuột: host câu đối và cành hoa đều pointer-events none
    expect(
      await page
        .locator("[data-season-inline='couplet']")
        .first()
        .evaluate((el) => getComputedStyle(el).pointerEvents),
      `${label}: câu đối pointer-events`,
    ).toBe("none");
    const box = await rectOf(left);
    await page.mouse.click((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    await expect(page.locator(LB), `${label}: bấm lên câu đối mở khung xem`).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(LB)).toHaveCount(0);

    // Vòng focus: ::after của nút ảnh (z-index 3) cao hơn cành hoa (z-index 0); đọc điểm ảnh mép trên
    const cover = page.locator('[data-season-slot="venue-hero-cover"]');
    await expect.poll(async () => (await pseudoRect(cover, "::after"))?.opacity ?? 0).toBe(1);
    await photoButtons(page).first().focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    expect(
      await page
        .locator("[data-cover] button")
        .first()
        .evaluate((el) => {
          const s = getComputedStyle(el, "::after");
          return { shadow: s.boxShadow, z: s.zIndex };
        }),
      `${label}: vòng focus`,
    ).toMatchObject({ z: "3" });
    const flower = (await pseudoRect(cover, "::after"))!;
    const frame = await rectOf(cover);
    await page.mouse.move(0, 0);
    const png = PNG.sync.read(await page.screenshot({ scale: "css", animations: "disabled" }));
    const y = Math.floor(frame.top + 2.5);
    const onFlower = pixelAt(png, (flower.left + flower.right) / 2, y);
    const reference = pixelAt(png, frame.left + (frame.right - frame.left) * 0.4, y);
    for (let i = 0; i < 3; i += 1) {
      expect(
        Math.abs(onFlower[i] - reference[i]),
        `${label}: điểm ảnh vòng focus trên cành hoa [${onFlower}] khác mép vòng [${reference}]`,
      ).toBeLessThanOrEqual(12);
    }
    await context.close();
  }
});

// ---------------------------------------------------------------------------------------------
// TC-1573, TC-1574: rỗng, 404
test("TC-1573 trạng thái rỗng: Dê 64px + chữ thật; tiêu đề, nút không bị che (/venues?q=…, /account/bookings)", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  for (const width of [375, 1280]) {
    for (const dark of [false, true]) {
      for (const where of ["venues", "bookings", "bookings-lỗi"] as const) {
        const label = `${where} ${width}px ${dark ? "Tối" : "Sáng"}`;
        const { page, context } = await openSeasonPage(
          browser,
          tetSetup("SITE", {
            dark,
            width,
            height: 900,
            role: where === "venues" ? undefined : "customer",
          }),
        );
        if (where === "bookings")
          await mockMyBookings(page, IN_SEASON, { upcoming: 0, past: 0, cancelled: 0 });
        if (where === "bookings-lỗi")
          await mockMyBookings(page, IN_SEASON, { upcoming: 0, past: 0, cancelled: 0 }, 500);
        await page.goto(where === "venues" ? "/venues?q=khongcosan" : "/account/bookings");
        await settle(page);
        const deco = page.locator('[data-season-deco="empty-tet"]');
        if (where === "bookings-lỗi") {
          // Trạng thái lỗi (có nút Thử lại) không đổi: không Dê
          await expect(page.getByRole("button", { name: "Thử lại" }).first(), label).toBeVisible();
          await expect(deco, `${label}: lỗi không có Dê`).toHaveCount(0);
          await context.close();
          continue;
        }
        await expect(deco, label).toHaveCount(1);
        const box = await rectOf(deco);
        expect(box.right - box.left, `${label}: bề rộng`).toBeCloseTo(128, 0);
        expect(box.bottom - box.top, `${label}: chiều cao`).toBeCloseTo(96, 0);
        const bg = await deco.evaluate((el) => {
          const s = getComputedStyle(el);
          return { image: s.backgroundImage, size: s.backgroundSize };
        });
        expect(bg.image, `${label}: Dê nhỏ`).toContain("de-nho-64");
        expect(bg.size, `${label}: cỡ 64`).toBe("64px 64px");
        // Dòng chữ thật, đọc được bằng trình đọc (không aria-hidden)
        const hint = page.getByText("Chọn môn và giờ để tìm sân còn trống.");
        await expect(hint, label).toBeVisible();
        expect(
          await hint.evaluate((el) => el.closest('[aria-hidden="true"]') === null),
          `${label}: dòng chữ không aria-hidden`,
        ).toBe(true);
        // Hình minh hoạ cũ ẩn, tiêu đề và nút giữ nguyên, không bị Dê che
        const title = page.getByText(
          where === "venues" ? "Không tìm thấy cụm sân phù hợp" : /chưa có đơn/i,
        );
        await expect(title.first(), label).toBeVisible();
        expect(overlapsShrunk(box, await rectOf(title.first())), `${label}: Dê đè tiêu đề`).toBe(
          false,
        );
        const action = page.getByRole("link", {
          name: where === "venues" ? "Xoá bộ lọc" : "Tìm sân",
        });
        if ((await action.count()) > 0) {
          await expect(action.first(), label).toBeVisible();
          expect(overlapsShrunk(box, await rectOf(action.first())), `${label}: Dê đè nút`).toBe(
            false,
          );
        }
        expect(await page.evaluate(noScrollX), `${label}: không cuộn ngang`).toBe(true);
        await context.close();
      }
    }
  }
});

test("TC-1574 404: Dê ngơ ngác thay hình sân + bóng, khung giữ cỡ, chữ và link giữ nguyên", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  for (const path of ["/khong-co", "/venues/slug-khong-co"]) {
    for (const dark of [false, true]) {
      for (const width of [375, 1280]) {
        const label = `${path} ${width}px ${dark ? "Tối" : "Sáng"}`;
        const off = await openSeasonPage(browser, offSetup({ dark, width, height: 900 }));
        await off.page.goto(path);
        await settle(off.page);
        const base = await rectOf(off.page.locator('[data-season-slot="not-found"]'));
        await off.context.close();

        const { page, context } = await openSeasonPage(
          browser,
          tetSetup("SITE", { dark, width, height: 900 }),
        );
        const response = await page.goto(path);
        expect(response?.status(), `${label}: HTTP`).toBe(404);
        await settle(page);
        const frame = page.locator('[data-season-slot="not-found"]');
        const box = await rectOf(frame);
        expect(box.bottom - box.top, `${label}: khung giữ chiều cao`).toBeCloseTo(
          base.bottom - base.top,
          0,
        );
        expect(box.right - box.left, `${label}: khung giữ bề rộng`).toBeCloseTo(
          base.right - base.left,
          0,
        );
        const art = await pseudoRect(frame, "::before");
        expect(
          art,
          `${label}: có Dê ngơ ngác (tet.css: ${await page.locator('link[href*="tet.css"]').count()} link, html: ${await page.evaluate(() => document.documentElement.getAttribute("data-season-scope"))})`,
        ).not.toBeNull();
        expect(art!.backgroundImage, label).toContain("de-ngo-ngac");
        // Hình sân + bóng cũ (svg con trực tiếp) bị ẩn
        expect(
          await frame.locator("> svg").evaluate((el) => getComputedStyle(el).visibility),
          `${label}: hình sân cũ ẩn`,
        ).toBe("hidden");
        await expect(page.getByRole("heading", { level: 1 }), label).toBeVisible();
        await expect(page.getByRole("link", { name: "Về trang chủ" }), label).toBeVisible();
        await context.close();
      }
    }
  }
});

/** Chờ khung chat mở xong: hộp không đổi qua 3 lần đọc cách nhau 2 khung hình và mọi hoạt ảnh hữu hạn đã xong. */
async function panelSettled(panel: Locator) {
  await expect
    .poll(
      async () =>
        panel.evaluate(async (el) => {
          const read = () => {
            const r = el.getBoundingClientRect();
            return [r.width, r.height, r.left, r.top].map((v) => v.toFixed(1)).join(",");
          };
          const frame = () =>
            new Promise<void>((done) =>
              requestAnimationFrame(() => requestAnimationFrame(() => done())),
            );
          const a = read();
          await frame();
          const b = read();
          await frame();
          const finite = el
            .getAnimations({ subtree: true })
            .filter((x) => x.effect?.getComputedTiming().iterations !== Infinity);
          return (
            a === b &&
            b === read() &&
            finite.every((x) => x.playState !== "running") &&
            el.getBoundingClientRect().width > 0
          );
        }),
      { message: "khung chat đã mở xong" },
    )
    .toBe(true);
}

// ---------------------------------------------------------------------------------------------
// TC-1577, TC-1650: Rái Cá trong khung chat
test("TC-1577 Rái Cá Tết: nút nổi 56px và khung chat như ngoài mùa; không che nút đóng / ô nhập", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  for (const width of [375, 1280]) {
    const label = `${width}px`;
    const off = await openSeasonPage(browser, offSetup({ width, height: 800 }));
    await off.page.goto("/");
    await settle(off.page);
    const offLauncher = await rectOf(
      off.page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }),
    );
    await off.page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }).click();
    const offDialog = off.page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
    await expect(offDialog).toBeVisible();
    await panelSettled(offDialog);
    const offPanel = await rectOf(offDialog);
    await off.context.close();

    const { page, context } = await openSeasonPage(
      browser,
      tetSetup("SITE", { width, height: 800 }),
    );
    await page.goto("/");
    await settle(page);
    const launcher = page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" });
    const lbox = await rectOf(launcher);
    expect(lbox.right - lbox.left, `${label}: nút nổi rộng`).toBeCloseTo(56, 0);
    expect(lbox.bottom - lbox.top, `${label}: nút nổi cao`).toBeCloseTo(56, 0);
    expect(lbox.right - lbox.left, `${label}: nút nổi như ngoài mùa`).toBeCloseTo(
      offLauncher.right - offLauncher.left,
      0,
    );
    const badge = launcher.locator('[data-season-deco="otter-tet"]');
    expect(await badge.evaluate((el) => getComputedStyle(el).backgroundImage), label).toContain(
      "rai-ca-li-xi",
    );
    expect(inside(await rectOf(badge), lbox, 1), `${label}: Rái Cá trong vòng tròn nút nổi`).toBe(
      true,
    );
    await launcher.click();
    const panel = page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" });
    await expect(panel).toBeVisible();
    await panelSettled(panel);
    const pbox = await rectOf(panel);
    expect(pbox.right - pbox.left, `${label}: khung chat rộng như ngoài mùa`).toBeCloseTo(
      offPanel.right - offPanel.left,
      0,
    );
    expect(pbox.bottom - pbox.top, `${label}: khung chat cao như ngoài mùa`).toBeCloseTo(
      offPanel.bottom - offPanel.top,
      0,
    );
    const art = panel.locator('[data-season-deco="otter-tet"]').first();
    await expect(art, `${label}: Rái Cá trong khung chat`).toBeVisible();
    const abox = await rectOf(art);
    for (const [name, locator] of [
      ["nút đóng", panel.getByRole("button", { name: "Đóng trò chuyện" })],
      ["ô nhập", panel.getByRole("textbox")],
    ] as const) {
      const other = await visibleRect(locator);
      if (other) expect(overlapsShrunk(abox, other), `${label}: Rái Cá che ${name}`).toBe(false);
    }
    await context.close();
  }
});

test("TC-1650 Rái Cá Tết: nút nổi chỉ tải rai-ca-li-xi (≤ 8 KB); cau-doi / canh-dao chỉ khi mở khung chat; ngoài mùa / TOGGLE / Noel không tải", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const otterFiles = (requests: string[]) => requests.filter((p) => /rai-ca-/.test(p));
  const sizesOf = (page: Page, name: string) =>
    page.evaluate(
      (n) =>
        performance
          .getEntriesByType("resource")
          .filter((e) => e.name.includes(n))
          .map((e) => (e as PerformanceResourceTiming).encodedBodySize),
      name,
    );
  // Tết SITE
  const tet = await openSeasonPage(browser, tetSetup("SITE", { width: 1280, height: 800 }));
  await tet.page.goto("/");
  await settle(tet.page);
  await tet.page.waitForTimeout(1000);
  const before = otterFiles(tet.requests);
  expect(
    before.some((p) => p.includes("rai-ca-li-xi")),
    "nút nổi tải rai-ca-li-xi",
  ).toBe(true);
  expect(
    before.some((p) => /cau-doi|canh-dao/.test(p)),
    "chưa mở khung chat thì chưa tải cau-doi / canh-dao",
  ).toBe(false);
  for (const size of await sizesOf(tet.page, "rai-ca-li-xi"))
    expect(size).toBeLessThanOrEqual(8 * 1024);
  await tet.page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }).click();
  await expect(tet.page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" })).toBeVisible();
  await settle(tet.page);
  // Hình câu đối / cành đào chỉ tải khi khung chat ở tư thế tương ứng (idle / nghĩ); lúc mở khung đang vẫy tay (lì xì)
  expect(otterFiles(tet.requests).length, "có hình Rái Cá").toBeGreaterThan(0);
  for (const name of ["rai-ca-cau-doi", "rai-ca-canh-dao"]) {
    for (const size of await sizesOf(tet.page, name))
      expect(size, name).toBeLessThanOrEqual(12 * 1024);
  }
  await tet.context.close();

  // Ngoài mùa, TẮT, TOGGLE: không tải hình Rái Cá Tết
  const variants = [
    { name: "ngoài mùa", seasons: [tetConfig("AUTO", "SITE")], now: vnTime("2027-02-13T12:00:00") },
    { name: "Tắt", seasons: [tetConfig("OFF", "SITE")], now: IN_SEASON },
    { name: "TOGGLE", seasons: [tetConfig("ON", "TOGGLE")], now: IN_SEASON },
  ];
  for (const v of variants) {
    const { page, context, requests } = await openSeasonPage(browser, {
      now: v.now,
      seasons: v.seasons,
      reducedMotion: true,
      width: 1280,
      height: 800,
    });
    await page.goto("/");
    await settle(page);
    await page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" }).click();
    await expect(page.getByRole("dialog", { name: "Trò chuyện với Rái Cá" })).toBeVisible();
    await settle(page);
    expect(otterFiles(requests), v.name).toEqual([]);
    await context.close();
  }

  // Noel: Rái Cá giữ mũ / khăn của Noel, không phần tử Tết
  const noel = await openSeasonPage(browser, {
    mode: "ON",
    scope: "SITE",
    reducedMotion: true,
    width: 1280,
    height: 800,
  });
  await noel.page.goto("/");
  await settle(noel.page);
  expect(otterFiles(noel.requests), "Noel").toEqual([]);
  const launcher = noel.page.getByRole("button", { name: "Mở trò chuyện với Rái Cá" });
  expect(
    await launcher
      .locator('[data-season-deco="otter-tet"]')
      .evaluate((el) => getComputedStyle(el).display),
    "Noel: không hình Tết",
  ).toBe("none");
  expect(
    await launcher
      .locator('[data-season-part="noel"]')
      .first()
      .evaluate((el) => getComputedStyle(el).display),
    "Noel: giữ mũ / khăn",
  ).not.toBe("none");
  await noel.context.close();
});

// ---------------------------------------------------------------------------------------------
// TC-1579: slot chỉ có ở Noel không rò sang Tết
test("TC-1579 mùa Tết SITE_FX: slot chỉ Noel không có trang trí; không request /themes/noel; /admin, /staff không trang trí Tết", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  // tet-nang-cao BR-02 bỏ AC-03.7 cho ô tìm sân, bộ lọc, bảng giá, tiến trình, thẻ Chi phí / Liên hệ, ô giờ (PR A)
  // và logo, thanh bên, đầu trang, chân trang (PR B): các slot đó nay có trang trí Tết riêng, kiểm ở
  // e2e/tet-nang-cao.spec.ts và e2e/tet-nang-cao-b.spec.ts.
  const NOEL_ONLY = ["venue-card", "venue-grid", "venue-hero-hat", "empty-otter-gift"];
  const { page, context, requests } = await openSeasonPage(browser, {
    seasons: [tetConfig("ON", "SITE_FX")],
    role: "customer",
    reducedMotion: true,
    width: 1280,
    height: 900,
  });
  const paths = [
    "/",
    "/venues",
    `/venues/${VENUE_SLUG}`,
    "/venues?q=khongcosan",
    "/account/bookings",
  ];
  await mockMyBookings(page, new Date(), { upcoming: 0, past: 0, cancelled: 0 });
  for (const path of paths) {
    await page.goto(path);
    await settle(page);
    await page.waitForTimeout(500);
    const offenders = await page.evaluate((slots) => {
      const bad: string[] = [];
      for (const slot of slots) {
        document.querySelectorAll(`[data-season-slot="${slot}"]`).forEach((el) => {
          for (const which of ["::before", "::after"] as const) {
            const s = getComputedStyle(el, which);
            const has = s.content !== "none" && s.content !== "normal" && s.display !== "none";
            if (has && s.backgroundImage !== "none")
              bad.push(`${slot}${which} ${s.backgroundImage}`);
            else if (has && s.content !== "none" && s.content !== '""')
              bad.push(`${slot}${which} content ${s.content}`);
          }
        });
      }
      document.querySelectorAll('[data-season-part="noel"], [data-season-snow]').forEach((el) => {
        const s = getComputedStyle(el);
        if (s.display !== "none")
          bad.push(`noel-part hiện: ${el.getAttribute("data-season-deco") ?? el.tagName}`);
      });
      return bad;
    }, NOEL_ONLY);
    expect(offenders, `${path}: slot Noel không được có trang trí Tết`).toEqual([]);
  }
  expect(
    requests.filter((p) => p.startsWith("/themes/noel")),
    "không request /themes/noel",
  ).toEqual([]);
  await context.close();

  // /admin, /staff: không hình Tết nặng (Hero, câu đối, lề, pháo hoa), không chỗ chèn hình
  for (const role of ["admin", "staff"] as const) {
    const area = await openSeasonPage(browser, {
      seasons: [tetConfig("ON", "SITE_FX")],
      role,
      reducedMotion: true,
      width: 1280,
      height: 900,
    });
    await area.page.goto(role === "admin" ? "/admin" : "/staff");
    await settle(area.page);
    await area.page.waitForTimeout(500);
    await expect(
      area.page.locator("[data-season-inline]"),
      `/${role}: không chỗ chèn hình Tết`,
    ).toHaveCount(0);
    expect(
      area.requests.filter((p) => /themes\/tet\/(hero-|cuon-|le-|phao-hoa|lan-mua|de-)/.test(p)),
      `/${role}: không hình Tết nặng`,
    ).toEqual([]);
    expect(
      await html(area.page).getAttribute("data-tet-fx"),
      `/${role}: không hiệu ứng Tết`,
    ).toBeNull();
    await area.context.close();
  }
});

// ---------------------------------------------------------------------------------------------
// TC-1588, TC-1589, TC-1590: vé và mã QR check-in
test("TC-1588 hộp thoại Mã check-in: thiệp giấy điệp, 4 góc mây + triện Xuân ngoài hộp trắng, ảnh QR ≥ 256px (8 tổ hợp)", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  for (const c of COMBOS) {
    const label = c.label;
    const { page, context } = await openSeasonPage(
      browser,
      tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900, role: "customer" }),
    );
    await mockMyBookings(page, IN_SEASON, { upcoming: 1, past: 0, cancelled: 0 });
    await openQrDialog(page);
    const card = page.locator(QR_CARD);
    const cardBox = await rectOf(card);
    const img = page.locator(QR_IMG);
    const imgBox = await rectOf(img);
    expect(imgBox.right - imgBox.left, `${label}: ảnh QR ≥ 256px`).toBeGreaterThanOrEqual(255.5);
    // Hộp trắng = phần tử cha của ảnh QR
    const white = await img.evaluate((el) => {
      const parent = el.parentElement as Element;
      const r = parent.getBoundingClientRect();
      return {
        bg: getComputedStyle(parent).backgroundColor,
        box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      };
    });
    expect(white.bg, `${label}: hộp trắng luôn nền trắng`).toBe("rgb(255, 255, 255)");
    // Thiệp nền giấy điệp ở cả Sáng và Tối; tiêu đề đỏ
    expect(
      await card.evaluate((el) => getComputedStyle(el).backgroundColor),
      `${label}: nền giấy điệp`,
    ).toBe("rgb(255, 248, 236)");
    expect(
      await card.locator('[data-slot="dialog-title"]').evaluate((el) => getComputedStyle(el).color),
      `${label}: tiêu đề đỏ`,
    ).toBe("rgb(200, 16, 46)");
    // 4 góc mây cuộn ở 4 góc thiệp, nằm trong thiệp, không chạm hộp trắng
    const corners = page.locator('[data-season-deco="tet-corner"]');
    await expect(corners, label).toHaveCount(4);
    for (let i = 0; i < 4; i += 1) {
      const corner = corners.nth(i);
      const where = (await corner.getAttribute("data-corner")) ?? "?";
      const box = await rectOf(corner);
      expect(inside(box, cardBox), `${label}: góc ${where} trong thiệp`).toBe(true);
      expect(overlapsShrunk(box, white.box), `${label}: góc ${where} đè hộp trắng`).toBe(false);
      const cx = (box.left + box.right) / 2;
      const cy = (box.top + box.bottom) / 2;
      const midX = (cardBox.left + cardBox.right) / 2;
      const midY = (cardBox.top + cardBox.bottom) / 2;
      expect(cx < midX, `${label}: góc ${where} đúng bên trái / phải`).toBe(where.endsWith("l"));
      expect(cy < midY, `${label}: góc ${where} đúng bên trên / dưới`).toBe(where.startsWith("t"));
    }
    // Triện tròn "Xuân" + vòng chữ năm ở khoảng đệm dưới khung QR
    const seal = page.locator('[data-season-deco="tet-seal"]');
    await expect(seal, label).toHaveCount(1);
    const sealBox = await rectOf(seal);
    expect(overlapsShrunk(sealBox, white.box, 2), `${label}: triện đè hộp trắng`).toBe(false);
    expect(sealBox.top, `${label}: triện dưới hộp trắng`).toBeGreaterThanOrEqual(
      white.box.bottom - 1,
    );
    expect(inside(sealBox, cardBox), `${label}: triện trong thiệp`).toBe(true);
    expect((await pseudoRect(seal, "::before"))?.backgroundImage, `${label}: vòng chữ`).toContain(
      "trien-vong",
    );
    expect((await pseudoRect(seal, "::after"))?.backgroundImage, `${label}: chữ Xuân`).toContain(
      "trien-chu",
    );
    // Quét điểm ảnh: dải đệm của hộp trắng (8px quanh ảnh QR, bỏ 8px bo góc) phải đúng #ffffff
    const png = PNG.sync.read(await page.screenshot({ scale: "css", animations: "disabled" }));
    const stray: string[] = [];
    const L = Math.ceil(white.box.left);
    const R = Math.floor(white.box.right);
    const T = Math.ceil(white.box.top);
    const B = Math.floor(white.box.bottom);
    const bandPx = (x: number, y: number) => {
      const p = pixelAt(png, x, y);
      if (p[0] !== 255 || p[1] !== 255 || p[2] !== 255) stray.push(`(${x},${y})=${p.slice(0, 3)}`);
    };
    for (let x = L + 9; x < R - 9; x += 2) {
      for (const y of [T + 2, T + 5, B - 3, B - 6]) bandPx(x, y);
    }
    for (let y = T + 9; y < B - 9; y += 2) {
      for (const x of [L + 2, L + 5, R - 3, R - 6]) bandPx(x, y);
    }
    expect(stray.slice(0, 5), `${label}: điểm ảnh lạ trong dải đệm trắng`).toEqual([]);
    expect(
      await card.evaluate((el) => el.scrollWidth <= el.clientWidth),
      `${label}: hộp thoại không cuộn ngang`,
    ).toBe(true);
    await context.close();
  }
});

test("TC-1589 mã QR trong thiệp Tết giải mã đúng bằng jsQR (8 tổ hợp)", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const c of COMBOS) {
    const { page, context } = await openSeasonPage(
      browser,
      tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900, role: "customer" }),
    );
    await mockMyBookings(page, IN_SEASON, { upcoming: 1, past: 0, cancelled: 0 });
    await openQrDialog(page);
    expect(await decodeViewport(page), `${c.label}: QR giải mã ra đúng mã check-in`).toBe(
      CHECK_IN_CODE,
    );
    await context.close();
  }
});

test("TC-1590 thẻ đơn Tết: góc mây / triện / cuống vé nằm trong thẻ, không che nhãn trạng thái, giá, nút (8 tổ hợp, 3 tab)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const widths = new Map<string, number>();
  for (const c of COMBOS) {
    const off = c.scope === "SITE";
    for (const tab of ["upcoming", "past", "cancelled"] as const) {
      const label = `${c.label} tab ${tab}`;
      const key = `${c.width}-${c.dark}-${tab}`;
      if (off && !widths.has(key)) {
        const base = await openSeasonPage(
          browser,
          offSetup({ dark: c.dark, width: c.width, height: 900, role: "customer" }),
        );
        await mockMyBookings(base.page, IN_SEASON, { upcoming: 1, past: 1, cancelled: 1 });
        await base.page.goto(`/account/bookings?tab=${tab}`);
        await settle(base.page);
        const box = await rectOf(base.page.locator('[data-season-slot="ticket-body"]'));
        widths.set(key, box.right - box.left);
        await base.context.close();
      }
      const { page, context } = await openSeasonPage(
        browser,
        tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900, role: "customer" }),
      );
      await mockMyBookings(page, IN_SEASON, { upcoming: 1, past: 1, cancelled: 1 });
      await page.goto(`/account/bookings?tab=${tab}`);
      await settle(page);
      const card = page.locator('[data-season-slot="ticket-body"]').first();
      await expect(card, label).toBeVisible();
      const box = await rectOf(card);
      expect(box.right - box.left, `${label}: bề rộng thẻ như ngoài mùa`).toBeCloseTo(
        widths.get(key)!,
        0,
      );
      const content: Array<[string, ReturnType<typeof visibleRect>]> = [
        ["tên cụm sân", visibleRect(card.locator("h2"))],
        ["nhãn trạng thái", visibleRect(card.locator("span.rounded-full").last())],
        ["giá", visibleRect(card.locator("span.text-lg"))],
        ["ngày giờ", visibleRect(card.locator('[data-season-slot="ticket-stamp"] li').first())],
        ["nút", visibleRect(card.locator("button").first())],
      ];
      const items = await Promise.all(content.map(async ([name, p]) => [name, await p] as const));
      if (tab === "upcoming") {
        // Vé: cuống đỏ ở trái (::before), cành hoa góc trên phải (::after), cuống không đè nội dung
        const stub = (await pseudoRect(card, "::before"))!;
        const branch = (await pseudoRect(card, "::after"))!;
        expect(stub, `${label}: cuống vé`).not.toBeNull();
        expect(stub.backgroundImage, `${label}: triện Xuân trên cuống`).toContain("trien-chu");
        expect(inside(stub, box), `${label}: cuống trong thẻ`).toBe(true);
        expect(inside(branch, box), `${label}: cành hoa trong thẻ`).toBe(true);
        for (const [name, other] of items) {
          if (!other) continue;
          expect(overlapsShrunk(stub, other), `${label}: cuống đè ${name}`).toBe(false);
          expect(overlapsShrunk(branch, other), `${label}: cành hoa đè ${name}`).toBe(false);
        }
      } else {
        const corner = (await pseudoRect(card, "::before"))!;
        expect(corner, `${label}: góc mây cuộn`).not.toBeNull();
        expect(inside(corner, box), `${label}: góc mây trong thẻ`).toBe(true);
        const stamp = card.locator('[data-season-slot="ticket-stamp"]');
        const seal = (await pseudoRect(stamp, "::after"))!;
        expect(seal, `${label}: triện đầu dê`).not.toBeNull();
        expect(seal.backgroundImage, label).toContain("trien-de");
        expect(inside(seal, box, 3), `${label}: triện đầu dê trong thẻ`).toBe(true);
        for (const [name, other] of items) {
          if (!other) continue;
          expect(overlapsShrunk(corner, other), `${label}: góc mây đè ${name}`).toBe(false);
          expect(overlapsShrunk(seal, other, 3), `${label}: triện đè ${name}`).toBe(false);
        }
      }
      // Vòng focus của nút / link trong thẻ không bị cắt: còn chừa ≥ 3px tới mép thẻ
      await page.keyboard.press("Tab");
      const target = card.locator("button, a").first();
      await target.focus();
      const tbox = await rectOf(target);
      expect(tbox.left - box.left, `${label}: chừa chỗ vòng focus (trái)`).toBeGreaterThanOrEqual(
        3,
      );
      expect(box.right - tbox.right, `${label}: chừa chỗ vòng focus (phải)`).toBeGreaterThanOrEqual(
        3,
      );
      expect(
        box.bottom - tbox.bottom,
        `${label}: chừa chỗ vòng focus (dưới)`,
      ).toBeGreaterThanOrEqual(3);
      expect(await page.evaluate(noScrollX), `${label}: không cuộn ngang`).toBe(true);
      await context.close();
    }
  }
});

// ---------------------------------------------------------------------------------------------
// TC-1596: tương phản
test("TC-1596 tương phản: pill Hero, thẻ cụm sân, thẻ đơn, thiệp lì xì ≥ 4,5:1; thiệp ngà ở cả Sáng và Tối; hình đỏ Tối có viền vàng", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  for (const dark of [false, true]) {
    const mode = dark ? "Tối" : "Sáng";
    const home = await openSeasonPage(
      browser,
      tetSetup("SITE", { dark, width: 1280, height: 900 }),
    );
    await home.page.goto("/");
    await settle(home.page);
    const pill = home.page.locator('[data-hero-text] [data-season-part="tet"]').first();
    if (await pill.count())
      expect(await contrastOf(pill), `${mode}: pill Hero`).toBeGreaterThanOrEqual(4.5);
    const card = home.page.locator('[data-season-slot="venue-card"]').first();
    for (const selector of ["h3 a", "[data-venue-price]", "p span.truncate"]) {
      if (await card.locator(selector).count())
        expect(
          await contrastOf(card.locator(selector)),
          `${mode}: thẻ cụm sân ${selector}`,
        ).toBeGreaterThanOrEqual(4.5);
    }
    await home.context.close();

    const mine = await openSeasonPage(
      browser,
      tetSetup("SITE", { dark, width: 1280, height: 900, role: "customer" }),
    );
    await mockMyBookings(mine.page, IN_SEASON, { upcoming: 1, past: 1, cancelled: 1 });
    for (const tab of ["upcoming", "past", "cancelled"]) {
      await mine.page.goto(`/account/bookings?tab=${tab}`);
      await settle(mine.page);
      const ticket = mine.page.locator('[data-season-slot="ticket-body"]').first();
      for (const [name, selector] of [
        ["tên cụm sân", "h2 a"],
        ["giá", "span.text-lg"],
        ["nhãn trạng thái", "span.rounded-full"],
        ["ngày giờ", '[data-season-slot="ticket-stamp"] li span'],
        ["Thanh toán tại sân", "p span.text-sm"],
      ] as const) {
        if (await ticket.locator(selector).count())
          expect(
            await contrastOf(ticket.locator(selector).last()),
            `${mode} ${tab}: ${name}`,
          ).toBeGreaterThanOrEqual(4.5);
      }
    }
    await mine.context.close();

    // Thiệp lì xì (SITE: mở sẵn): nền ngà ở cả hai giao diện, chữ đủ tương phản; hình đỏ Tối có viền vàng
    const ok = await openSeasonPage(
      browser,
      tetSetup("SITE", { dark, width: 1280, height: 900, role: "customer", now: undefined }),
    );
    await mockBookingPost(ok.page, { id: 987654, mode: "created" });
    await openBookingForm(ok.page);
    await confirmButton(ok.page).click();
    await expect(ok.page.getByRole("heading", { name: "Đặt sân thành công" })).toBeVisible();
    const tetCard = ok.page.locator("[data-tet-card]");
    expect(
      await tetCard.evaluate((el) => getComputedStyle(el).backgroundColor),
      `${mode}: thiệp ngà`,
    ).toBe("rgb(255, 248, 236)");
    for (const [name, selector] of [
      ["giá trị", "dl dd >> nth=0"],
      ["nhãn", "dl dt >> nth=0"],
      ["câu chúc", "[data-tet-wish]"],
    ] as const) {
      expect(
        await contrastOf(tetCard.locator(selector)),
        `${mode}: thiệp lì xì ${name}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    // Chữ trực tiếp trên nền đỏ: so với màu sáng nhất của gradient (#b8241f)
    expect(
      await contrastOf(ok.page.locator("[data-tet-on-red] h2"), "#b8241f"),
      `${mode}: tiêu đề trên nền đỏ`,
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      await ok.page
        .locator('[data-season-deco="tet-lixi-bag"]')
        .evaluate((el) => getComputedStyle(el).boxShadow),
      `${mode}: bao đỏ có viền vàng`,
    ).toContain("rgb(245, 197, 24)");
    await ok.context.close();
  }
});

// ---------------------------------------------------------------------------------------------
// TC-1592 (trang tĩnh), CLS ở / /venues /venues/[slug] /account/bookings 404
const CLS_PAGES: Array<{ path: string; role?: "customer"; mock?: boolean }> = [
  { path: "/" },
  { path: "/venues" },
  { path: `/venues/${VENUE_SLUG}` },
  { path: "/account/bookings", role: "customer", mock: true },
  { path: "/khong-co" },
];
for (const p of CLS_PAGES) {
  test(`TC-1592 CLS do Tết ≈ 0 ở ${p.path} (8 tổ hợp + 1440 x 900); 375px không cuộn ngang`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    type Cfg = { width: number; dark: boolean; scope: "SITE" | "SITE_FX"; label: string };
    const configs: Cfg[] = [
      ...COMBOS,
      { width: 1440, dark: true, scope: "SITE", label: "1440px Tối SITE" },
    ];
    const measure = async (
      setup: Parameters<typeof openSeasonPage>[1],
      p: (typeof CLS_PAGES)[number],
      tet: boolean,
    ): Promise<{ cls: number; noScroll: boolean; tetShifts: string[] }> => {
      const { page, context } = await openSeasonPage(browser, setup);
      try {
        if (p.mock) await mockMyBookings(page, IN_SEASON, { upcoming: 1, past: 0, cancelled: 0 });
        await page.goto(p.path);
        await settle(page);
        // Bộ đo gắn bằng addInitScript: tải lại để đo từ đầu, rồi chờ trang đứng yên (hình trễ đã chèn)
        await installClsProbe(page);
        await page.reload();
        await settle(page);
        if (tet) await lateReady(page);
        await page
          .locator("[data-season-inline]:not([data-ready])")
          .first()
          .waitFor({ state: "detached", timeout: 4000 })
          .catch(() => undefined);
        await page.waitForTimeout(800);
        return await readClsProbe(page);
      } finally {
        await context.close();
      }
    };
    {
      const base = new Map<string, number>();
      for (const c of configs) {
        const label = `${p.path} ${c.label}`;
        const key = `${c.width}-${c.dark}`;
        if (!base.has(key)) {
          const off = await measure(
            offSetup({ dark: c.dark, width: c.width, height: 900, role: p.role }),
            p,
            false,
          );
          base.set(key, off.cls);
        }
        const on = await measure(
          tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900, role: p.role }),
          p,
          true,
        );
        expect(on.tetShifts, `${label}: lần dịch có nguồn là phần tử Tết`).toEqual([]);
        expect(
          on.cls - base.get(key)!,
          `${label}: CLS Tết so với ngoài mùa (sai số nền 0,005)`,
        ).toBeLessThanOrEqual(0.005);
        expect(on.noScroll, `${label}: không cuộn ngang`).toBe(true);
      }
    }
  });
}

// ---------------------------------------------------------------------------------------------
// TC-1655: Noel không đổi
test("TC-1655 Noel không đổi: 25/12/2026 đủ trang Noel, không dấu vết Tết; 13/02/2027 ngoài mùa không dấu vết", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const noelDay = vnTime("2026-12-25T12:00:00");
  const seasons = [noelConfig("AUTO", "SITE_FX"), tetConfig("AUTO", "SITE_FX")];
  const paths = ["/", `/venues/${VENUE_SLUG}`, "/khong-co", "/account/bookings"];
  for (const width of [1280, 375]) {
    const { page, context, requests } = await openSeasonPage(browser, {
      now: noelDay,
      seasons,
      dark: true,
      reducedMotion: false,
      width,
      height: 900,
      role: "customer",
    });
    await mockMyBookings(page, noelDay, { upcoming: 1, past: 0, cancelled: 0 });
    const gsap = watchGsap(page);
    for (const path of paths) {
      await page.goto(path);
      await settle(page);
      const label = `Noel ${width}px ${path}`;
      expect(await html(page).getAttribute("data-season"), `${label}: Noel`).toBe("noel");
      expect(
        await html(page).getAttribute("data-season-zodiac"),
        `${label}: không con giáp`,
      ).toBeNull();
      await expect(page.locator('link[href*="tet.css"]'), `${label}: không tet.css`).toHaveCount(0);
      await expect(
        page.locator("[data-season-inline] > *"),
        `${label}: không hình Tết được chèn`,
      ).toHaveCount(0);
      const snow = await page.locator("[data-season-snow] > span").count();
      expect(snow, `${label}: có tuyết`).toBeGreaterThan(0);
      expect(snow, `${label}: tuyết không quá mức`).toBeLessThanOrEqual(width === 375 ? 25 : 50);
    }
    expect(
      requests.filter((p) => p.startsWith("/themes/tet")),
      `Noel ${width}px: không request /themes/tet`,
    ).toEqual([]);
    expect(await gsap.loaded(), `Noel ${width}px: không GSAP`).toBe(false);
    await context.close();
  }
  // Ngoài mùa (13/02/2027): không dấu vết cả Tết lẫn Noel
  const out = await openSeasonPage(browser, {
    now: vnTime("2027-02-13T12:00:00"),
    seasons,
    dark: true,
    reducedMotion: false,
    width: 1280,
    height: 900,
  });
  for (const path of ["/", `/venues/${VENUE_SLUG}`]) {
    await out.page.goto(path);
    await settle(out.page);
    expect(await html(out.page).getAttribute("data-season"), `ngoài mùa ${path}`).toBeNull();
    await expect(out.page.locator("[data-season-snow]")).toHaveCount(0);
  }
  expect(
    out.requests.filter((p) => p.startsWith("/themes/")),
    "ngoài mùa: 0 request /themes/",
  ).toEqual([]);
  await out.context.close();
});

// ---------------------------------------------------------------------------------------------
// TC-1656: LCP
test("TC-1656 LCP không phải hình trang trí Tết; ở /venues/[slug] LCP là ảnh bìa; hình Tết chèn sau load (8 tổ hợp)", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  for (const path of ["/", `/venues/${VENUE_SLUG}`]) {
    for (const c of COMBOS) {
      const label = `${path} ${c.label}`;
      const { page, context } = await openSeasonPage(
        browser,
        tetSetup(c.scope, { dark: c.dark, width: c.width, height: 900 }),
      );
      await page.addInitScript(() => {
        const w = window as unknown as {
          __lcp: { url: string; tag: string; deco: boolean; cover: boolean } | null;
          __atLoad: number[];
          __bgAtDcl: string;
        };
        w.__lcp = null;
        w.__atLoad = [];
        w.__bgAtDcl = "";
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as Array<{
            url: string;
            element: Element | null;
          }>) {
            const el = e.element;
            w.__lcp = {
              url: e.url,
              tag: el?.tagName ?? "?",
              deco: !!el?.closest?.("[data-season-inline], [data-season-deco], [data-season-part]"),
              cover: !!el?.closest?.("[data-cover]"),
            };
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
        window.addEventListener("load", () => {
          w.__atLoad = [...document.querySelectorAll("[data-season-inline]")].map(
            (h) => h.childElementCount,
          );
        });
        document.addEventListener("DOMContentLoaded", () => {
          const hero = document.querySelector('[data-season-slot="hero"]');
          if (hero) w.__bgAtDcl = getComputedStyle(hero).backgroundImage;
        });
      });
      await page.goto(path);
      await settle(page);
      await lateReady(page);
      await page.waitForTimeout(600);
      const data = await page.evaluate(() => {
        const w = window as unknown as {
          __lcp: { url: string; tag: string; deco: boolean; cover: boolean } | null;
          __atLoad: number[];
          __bgAtDcl: string;
        };
        return { lcp: w.__lcp, atLoad: w.__atLoad, bg: w.__bgAtDcl };
      });
      expect(data.lcp, `${label}: có LCP`).not.toBeNull();
      expect(data.lcp!.url, `${label}: LCP không phải hình /themes/`).not.toContain("/themes/");
      expect(data.lcp!.deco, `${label}: LCP không phải phần tử trang trí`).toBe(false);
      if (path !== "/") {
        expect(data.lcp!.tag, `${label}: LCP là ảnh bìa`).toBe("IMG");
        expect(data.lcp!.cover, `${label}: LCP nằm trong khung ảnh bìa`).toBe(true);
      }
      // SVG chèn sau load + rảnh: lúc `load` các chỗ chèn còn rỗng
      expect(
        data.atLoad.every((n) => n === 0),
        `${label}: hình Tết chưa có lúc load`,
      ).toBe(true);
      if (path === "/") expect(data.bg, `${label}: nền gradient có ngay`).toContain("gradient");
      await context.close();
    }
  }
});

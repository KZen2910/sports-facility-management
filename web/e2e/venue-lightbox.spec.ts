import { expect, test } from "@playwright/test";
import {
  axeSerious,
  boxOf,
  clsLog,
  measureCls,
  openSeasonPage,
  overlaps,
  pseudo,
  pseudoBox,
  settle,
  type SeasonSetup,
} from "./season-support";
import {
  LB,
  VENUE_PATH,
  counter,
  openLightbox,
  openVenue,
  photoButtons,
  scaleOf,
  settledScale,
  translateXOf,
  waitMotionDone,
} from "./venue-lightbox-support";

// venue-lightbox (FE-10): khung xem ảnh cụm sân phóng to ở 1280px. Công khai, không đăng nhập. Dữ liệu seed
// `nha-thi-dau-binh-minh` có 1 bìa + 3 ảnh = 4 ảnh. KHÔNG chạy cục bộ: chỉ chạy ở CI (docs/testing.md).
// Cử chỉ cảm ứng và 375px ở venue-lightbox.mobile.spec.ts.

type Combo = { name: string; setup: SeasonSetup; noel: boolean; fx: boolean };
const COMBOS: Combo[] = [false, true].flatMap((dark) => {
  const tone = dark ? "Tối" : "Sáng";
  return [
    { name: `OFF ${tone}`, setup: { mode: "OFF" as const, dark }, noel: false, fx: false },
    { name: `TOGGLE ${tone}`, setup: { scope: "TOGGLE" as const, dark }, noel: false, fx: false },
    { name: `SITE ${tone}`, setup: { scope: "SITE" as const, dark }, noel: true, fx: false },
    { name: `SITE_FX ${tone}`, setup: { scope: "SITE_FX" as const, dark }, noel: true, fx: true },
  ];
});

test.describe("Mở, chuyển, đóng (1280px)", () => {
  test("TC-1410, TC-1424, TC-1467: bìa -> 1 / 4; ảnh nhỏ thứ 2 -> 3 / 4; nút và phím; Esc trả focus", async ({
    page,
  }) => {
    await openVenue(page);
    await expect(photoButtons(page).first()).toHaveCSS("cursor", "zoom-in");
    await openLightbox(page, 0);
    await expect(counter(page)).toHaveText("1 / 4");
    expect(
      await page.evaluate(() => document.activeElement?.closest("[data-lightbox]") !== null),
    ).toBe(true);

    const dialog = page.locator(LB);
    const next = dialog.getByRole("button", { name: "Ảnh sau", exact: true });
    const prev = dialog.getByRole("button", { name: "Ảnh trước", exact: true });
    await expect(prev).toHaveAttribute("aria-disabled", "true");
    for (const label of ["2 / 4", "3 / 4", "4 / 4"]) {
      await next.click();
      await expect(counter(page)).toHaveText(label);
    }
    await expect(next).toHaveAttribute("aria-disabled", "true");
    // Playwright chờ nút "enabled" nên không click() được nút aria-disabled: bắn sự kiện click trực tiếp
    await next.dispatchEvent("click");
    await page.keyboard.press("ArrowRight");
    await expect(counter(page)).toHaveText("4 / 4");
    await prev.click();
    await page.keyboard.press("ArrowLeft");
    await expect(counter(page)).toHaveText("2 / 4");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(photoButtons(page).nth(0)).toBeFocused();

    await photoButtons(page).nth(2).click();
    await expect(counter(page)).toHaveText("3 / 4");
    await waitMotionDone(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // nút đã bấm để mở, không phải ảnh đang xem
    await expect(photoButtons(page).nth(2)).toBeFocused();
  });

  test("TC-1412: không gọi /api/* khi mở, chuyển, đóng", async ({ page }) => {
    await openVenue(page);
    const api: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith("/api/")) api.push(pathname);
    });
    await openLightbox(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await expect(page.locator(LB)).toHaveCount(0);
    expect(api).toEqual([]);
  });

  test("TC-1451, TC-1468: nút Đóng >= 44px và đóng ngay; bấm nền đóng sau ~0,3 s; bấm ảnh không đóng", async ({
    page,
  }) => {
    await openVenue(page);
    await openLightbox(page);
    const close = page.locator(LB).getByRole("button", { name: "Đóng", exact: true });
    const size = await close.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);

    await page.locator('[data-active="true"] [data-frame]').click();
    await page.waitForTimeout(450);
    await expect(page.locator(LB)).toBeVisible();

    const elapsed = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const dialog = document.querySelector("[data-lightbox]") as HTMLElement;
          const start = performance.now();
          const timer = setInterval(() => {
            if (!document.querySelector("[data-lightbox]")) {
              clearInterval(timer);
              resolve(performance.now() - start);
            }
          }, 10);
          const init = {
            pointerId: 9,
            pointerType: "mouse",
            clientX: 5,
            clientY: 5,
            button: 0,
            bubbles: true,
          };
          dialog.dispatchEvent(new PointerEvent("pointerdown", init));
          dialog.dispatchEvent(new PointerEvent("pointerup", init));
        }),
    );
    expect(elapsed).toBeGreaterThanOrEqual(250); // chờ phân biệt chạm đúp (QB-1)
    expect(elapsed).toBeLessThanOrEqual(900); // 0,3 s + dung sai CI + hiệu ứng đóng

    await openLightbox(page);
    const quick = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const start = performance.now();
          const timer = setInterval(() => {
            if (!document.querySelector("[data-lightbox]")) {
              clearInterval(timer);
              resolve(performance.now() - start);
            }
          }, 10);
          (
            document.querySelector('[data-lightbox] button[aria-label="Đóng"]') as HTMLButtonElement
          ).click();
        }),
    );
    expect(quick).toBeLessThanOrEqual(600);
  });

  test("TC-1425: kéo chuột 100px đổi ảnh, 30px giữ nguyên", async ({ page }) => {
    await openVenue(page);
    await openLightbox(page);
    const frame = (await page.locator('[data-active="true"] [data-frame]').boundingBox())!;
    const y = frame.y + frame.height / 2;
    const x = frame.x + frame.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 15, y, { steps: 3 });
    await page.mouse.move(x - 30, y, { steps: 3 });
    await page.mouse.up();
    await expect(counter(page)).toHaveText("1 / 4");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 50, y, { steps: 5 });
    await page.mouse.move(x - 100, y, { steps: 5 });
    await page.mouse.up();
    await expect(counter(page)).toHaveText("2 / 4");
  });

  test("TC-1427: ảnh kề được tải trước, ảnh xa chưa", async ({ page }) => {
    await openVenue(page);
    const images: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/_next/image") images.push(request.url());
    });
    await openLightbox(page);
    await settle(page);
    const slides = page.locator("[data-active]");
    await expect(slides.nth(1).locator("img")).toHaveCount(1);
    await expect(slides.nth(3).locator("img")).toHaveCount(0);
    expect(images.length).toBeGreaterThanOrEqual(2);
  });

  test("TC-1428: ảnh lỗi -> 'Không tải được ảnh' + 'Thử lại'; vẫn chuyển / đóng được", async ({
    page,
  }) => {
    await openVenue(page);
    const target = await photoButtons(page).nth(1).locator("img").getAttribute("src");
    const key = new URL(target!, page.url()).searchParams.get("url");
    await page.route("**/_next/image**", (route) =>
      new URL(route.request().url()).searchParams.get("url") === key
        ? route.abort()
        : route.continue(),
    );
    await openLightbox(page);
    await page.keyboard.press("ArrowRight");
    const slide = page.locator('[data-active="true"]');
    await expect(slide.getByText("Không tải được ảnh", { exact: true })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(counter(page)).toHaveText("3 / 4");
    await page.keyboard.press("ArrowLeft");
    await page.unroute("**/_next/image**");
    await slide.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(slide.getByText("Không tải được ảnh", { exact: true })).toHaveCount(0);
    await expect(slide.locator("img")).toBeVisible();
  });
});

test.describe("Bàn phím và phóng", () => {
  test("TC-1411, TC-1469, TC-1446: Enter mở; Tab vòng trong khung; + - 0", async ({ page }) => {
    await openVenue(page);
    await photoButtons(page).first().focus();
    await expect(photoButtons(page).first()).toHaveAttribute("aria-label", /^Xem ảnh lớn:/);
    await page.keyboard.press("Enter");
    await expect(page.locator(LB)).toBeVisible();
    await waitMotionDone(page);
    const labels: string[] = [];
    for (let i = 0; i < 6; i++) {
      labels.push(
        await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""),
      );
      await page.keyboard.press("Tab");
    }
    expect(labels[0]).toBe("Đóng");
    expect(labels[5]).toBe("Đóng");
    expect(
      await page.evaluate(() => document.activeElement?.closest("[data-lightbox]") !== null),
    ).toBe(true);
    const outline = await page.evaluate(
      () => getComputedStyle(document.activeElement as Element).outlineStyle,
    );
    expect(outline).not.toBe("none");

    await page.keyboard.press("+");
    expect(await settledScale(page)).toBeCloseTo(2, 1);
    await page.keyboard.press("+");
    expect(await settledScale(page)).toBeCloseTo(3, 1);
    await page.keyboard.press("-");
    expect(await settledScale(page)).toBeCloseTo(2, 1);
    await page.keyboard.press("0");
    expect(await settledScale(page)).toBeCloseTo(1, 1);
  });

  test("TC-1447, TC-1448, TC-1450: nút, bấm đúp, con lăn không phóng; kéo bị kẹp; đổi ảnh về 1x", async ({
    page,
  }) => {
    await openVenue(page);
    await openLightbox(page);
    const dialog = page.locator(LB);
    const zoomIn = dialog.getByRole("button", { name: "Phóng to", exact: true });
    await zoomIn.click();
    await zoomIn.click();
    expect(await settledScale(page)).toBeCloseTo(3, 1);
    await dialog.getByRole("button", { name: "Thu nhỏ", exact: true }).click();
    expect(await settledScale(page)).toBeCloseTo(2, 1);

    // kéo chuột 300px vượt mép: bị kẹp, không đổi ảnh
    const frame = (await page.locator('[data-active="true"] [data-frame]').boundingBox())!;
    const stage = (await page.locator("[data-stage]").boundingBox())!;
    const y = frame.y + frame.height / 2;
    const x = frame.x + frame.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 150, y, { steps: 5 });
    await page.mouse.move(x - 300, y, { steps: 5 });
    await page.mouse.up();
    await expect(counter(page)).toHaveText("1 / 4");
    const maxPan = Math.max(0, (2 * frame.width - stage.width) / 2);
    expect(Math.abs(await translateXOf(page))).toBeLessThanOrEqual(maxPan + 1);

    await page.keyboard.press("0");
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -400);
    expect(await settledScale(page)).toBeCloseTo(1, 1);
    await page.mouse.dblclick(x, y);
    expect(await settledScale(page)).toBeCloseTo(2, 1);
    await page.mouse.dblclick(x, y);
    expect(await settledScale(page)).toBeCloseTo(1, 1);

    await page.keyboard.press("+");
    await page.keyboard.press("ArrowRight");
    await expect(counter(page)).toHaveText("2 / 4");
    expect(await settledScale(page)).toBeCloseTo(1, 1);
    await page.keyboard.press("Escape");
    await expect(page.locator(LB)).toHaveCount(0);
    await openLightbox(page);
    expect(await scaleOf(page)).toBeCloseTo(1, 1);
  });
});

test.describe("Nút Back", () => {
  test("TC-1470, TC-1471, TC-1472: Back đóng khung, ở lại trang, giữ cuộn; Esc không để mục thừa", async ({
    page,
  }) => {
    await openVenue(page);
    await page.evaluate(() => {
      (window as unknown as { __lightboxMarker?: number }).__lightboxMarker = 1;
      window.scrollTo(0, 200);
    });
    const urlBefore = page.url();
    const lengthBefore = await page.evaluate(() => history.length);
    await openLightbox(page);
    // đo sau khi mở: Playwright có thể cuộn nút vào khung nhìn trước khi bấm, việc đó không phải lỗi của khung xem
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(await page.evaluate(() => history.length)).toBe(lengthBefore + 1);
    await page.goBack();
    await expect(page.locator(LB)).toHaveCount(0);
    expect(page.url()).toBe(urlBefore);
    expect(
      await page.evaluate(
        () => (window as unknown as { __lightboxMarker?: number }).__lightboxMarker,
      ),
    ).toBe(1);
    expect(
      Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore),
    ).toBeLessThanOrEqual(1);
    await expect(photoButtons(page).first()).toBeFocused();
    await page.goForward();
    await expect(page.locator(LB)).toHaveCount(0); // Forward không mở lại khung (TQ-3)
    // Forward dừng ở mục lịch sử cũ còn state sfcLightbox (TQ-3, chấp nhận): lùi về mục gốc trước khi kiểm Esc
    await page.goBack();
    await expect(page.locator(LB)).toHaveCount(0);

    await openLightbox(page);
    await page.keyboard.press("Escape");
    await expect(page.locator(LB)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => history.state?.sfcLightbox)).toBeUndefined();

    // Esc rồi bấm ảnh ngay: popstate của lần đóng trước không đóng nhầm khung mới.
    // Lưu ý: click của Playwright tự chờ lớp nền đóng xong (actionability) nên lần bấm thứ hai thường tới
    // sau popstate; nhánh pendingBack (hoãn pushState) do unit TC-1459 phủ, spec này chỉ kiểm kết quả cuối.
    await photoButtons(page).first().click();
    await page.keyboard.press("Escape");
    await photoButtons(page).first().click();
    await page.waitForTimeout(600);
    await expect(page.locator(LB)).toBeVisible();
  });
});

test.describe("Chuyển động", () => {
  test("TC-1474: giảm chuyển động -> không animation, transition 0s", async ({ browser }) => {
    const { page, context } = await openSeasonPage(browser, { mode: "OFF", reducedMotion: true });
    await openVenue(page);
    await photoButtons(page).first().click();
    await expect(page.locator(LB)).toBeVisible();
    const running = await page.evaluate(
      () => document.querySelector("[data-lightbox]")!.getAnimations({ subtree: true }).length,
    );
    expect(running).toBe(0);
    for (const sel of ["[data-track]", '[data-active="true"] [data-zoom]']) {
      await expect(page.locator(sel)).toHaveCSS("transition-duration", "0s");
    }
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("+");
    await expect(counter(page)).toHaveText("2 / 4");
    await context.close();
  });

  test("TC-1475: chuyển động thường, chuyển ảnh <= 0,25 s, mở <= 0,2 s", async ({ page }) => {
    await openVenue(page);
    await openLightbox(page);
    const timing = await page.evaluate(() => {
      const content = document.querySelector("[data-lightbox]") as HTMLElement;
      const track = document.querySelector("[data-track]") as HTMLElement;
      return {
        open: getComputedStyle(content).animationDuration,
        track: getComputedStyle(track).transitionDuration,
      };
    });
    expect(Number.parseFloat(timing.track)).toBeLessThanOrEqual(0.25);
    expect(Number.parseFloat(timing.open)).toBeLessThanOrEqual(0.2);
  });
});

test.describe("Hiệu năng, SEO, tải lười", () => {
  test("TC-1487: CLS = 0 khi mở, chuyển, đóng khung xem (OFF và SITE_FX)", async ({ browser }) => {
    // CLS nền của trang (thanh header đổi chỗ khi biết đăng nhập, số đếm khi dữ liệu về) dao động
    // 0,002 – 0,006 kể cả khi tắt mùa (xem expectNoNoelShift trong season-support.ts) và không do khung xem
    // gây ra. Nên tải trang và chờ yên TRƯỚC, rồi chỉ đo phần mở / chuyển / đóng: phần đó phải đúng 0.
    for (const setup of [{ mode: "OFF" as const }, { scope: "SITE_FX" as const }]) {
      const { page, context } = await openSeasonPage(browser, setup);
      await openVenue(page);
      // networkidle chưa đủ: trên CI thanh header (nút đăng nhập) và chữ ở breadcrumb / thẻ còn đổi bề
      // rộng sau đó (đổi font, dữ liệu về) – các lần dịch này không do khung xem. Chờ tới khi trang đứng
      // yên thật (một cửa sổ 500 ms không có lần dịch nào, tối đa 10 lần) rồi mới đo phần của khung xem.
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      for (let i = 0; i < 10; i++) {
        const idle = await measureCls(page, () => page.waitForTimeout(500));
        if (idle === 0) break;
      }
      const cls = await measureCls(page, async () => {
        await openLightbox(page);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Escape");
        await expect(page.locator(LB)).toHaveCount(0);
      });
      expect(cls, `lần dịch bố cục:\n${await clsLog(page)}`).toBe(0);
      await context.close();
    }
  });

  test("TC-1488, TC-1489: trang phía sau không xê dịch khi khoá cuộn; LCP giữ nguyên", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { mode: "OFF" });
    await openVenue(page);
    const before = { h1: await boxOf(page, "h1"), cover: await boxOf(page, "[data-cover]") };
    await openLightbox(page);
    const during = { h1: await boxOf(page, "h1"), cover: await boxOf(page, "[data-cover]") };
    for (const key of ["h1", "cover"] as const) {
      const a = before[key];
      const b = during[key];
      expect(a, `${key} trước khi mở`).not.toBeNull();
      expect(b, `${key} trong lúc mở`).not.toBeNull();
      expect(Math.abs(a!.left - b!.left)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(a!.top - b!.top)).toBeLessThanOrEqual(0.5);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator(LB)).toHaveCount(0);
    await expect(page.locator("[data-cover] img").first()).toHaveAttribute("fetchpriority", "high");
    expect(await page.locator('link[rel="preload"][as="image"]').count()).toBeGreaterThan(0);
    await context.close();
  });

  test("TC-1490: không tải khung xem tới khi rê chuột; rê -> tải trước; bấm hiện <= 0,3 s", async ({
    page,
  }) => {
    // Đọc nội dung các tệp .js (không đếm số request: trang còn tải chunk khác sau settle). Chunk khung xem
    // là chunk duy nhất chứa chuỗi "Ảnh trước" (nhãn nút), nên có / không có chunk đó là bằng chứng tải lười.
    const MARKER = "Ảnh trước";
    const bodies: Promise<string>[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.endsWith(".js")) {
        bodies.push(response.text().catch(() => ""));
      }
    });
    const hasLightboxChunk = async () =>
      (await Promise.all([...bodies])).some((text) => text.includes(MARKER));
    await openVenue(page);
    expect(await hasLightboxChunk()).toBe(false);
    await photoButtons(page).first().hover();
    await expect.poll(hasLightboxChunk).toBe(true);
    await settle(page);
    const elapsed = await photoButtons(page)
      .first()
      .evaluate(
        (button) =>
          new Promise<number>((resolve) => {
            const start = performance.now();
            const poll = () => {
              if (document.querySelector("[data-lightbox], [data-lightbox-loading]")) {
                resolve(performance.now() - start);
              } else requestAnimationFrame(poll);
            };
            (button as HTMLButtonElement).click();
            poll();
          }),
      );
    expect(elapsed).toBeLessThanOrEqual(300);
  });

  test("TC-1491: HTML server có ảnh, alt, 1 h1; không có khung xem", async ({ request }) => {
    const html = await (await request.get(VENUE_PATH)).text();
    expect(html).toContain('aria-label="Xem ảnh lớn:');
    expect(html).toContain('aria-label="Bộ ảnh cụm sân"');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("data-lightbox");
    const buttons = html.match(/aria-label="Xem ảnh lớn:/g)?.length ?? 0;
    expect(buttons).toBeGreaterThanOrEqual(1);
    expect(html.match(/<img[^>]+alt="[^"]+"/g)?.length ?? 0).toBeGreaterThanOrEqual(buttons);
  });
});

test.describe("Noel và giao diện (8 tổ hợp)", () => {
  for (const combo of COMBOS) {
    test(`${combo.name}: nút phóng to không giao mũ / tuyết đọng; khung đen, không trang trí; axe sạch`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, combo.setup);
      await openVenue(page);

      // Trên trang (AC-05.1)
      expect(await page.locator("[data-cover] [aria-hidden] svg").count()).toBeGreaterThan(0);
      const icon = await boxOf(page, "[data-cover] [aria-hidden] svg");
      const cover = await boxOf(page, "[data-cover]");
      expect(icon).not.toBeNull();
      await expect(page.locator('[data-season-slot="venue-hero-hat"]')).toHaveCount(1);
      if (combo.noel) {
        const hat = await pseudoBox(page, '[data-season-slot="venue-hero-hat"]', "::before");
        const snow = await pseudoBox(page, '[data-season-slot="venue-hero-cover"]', "::after");
        for (const deco of [hat, snow]) if (deco && icon) expect(overlaps(icon, deco)).toBe(false);
      }
      if (icon && cover) {
        expect(icon.right).toBeGreaterThan((cover.left + cover.right) / 2);
        expect(icon.bottom).toBeGreaterThan((cover.top + cover.bottom) / 2);
      }

      // Vòng focus vẽ bằng ::after z-index 3, cao hơn mũ (2)
      await photoButtons(page).first().focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      expect(await pseudo(page, "[data-cover] button", "::after", "box-shadow")).not.toBe("none");
      expect(await pseudo(page, "[data-cover] button", "::after", "z-index")).toBe("3");

      // Bấm vào điểm thuộc cả hộp mũ lẫn hộp bìa: vẫn mở khung (mũ pointer-events: none)
      if (combo.noel && cover) {
        await page.mouse.click(cover.left + 12, cover.top + 12);
        await expect(page.locator(LB)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(LB)).toHaveCount(0);
      }

      await openLightbox(page);
      // Màu computed của Tailwind v4 là color(srgb ...) / oklab(...) chứ không phải rgba(): vẽ lên canvas 1x1
      // rồi đọc điểm ảnh (mã nội tuyến, không gọi hàm Node trong evaluate)
      const overlay = await page.evaluate(() => {
        const bg = getComputedStyle(
          document.querySelector('[data-slot="dialog-overlay"]') as Element,
        ).backgroundColor;
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return { rgb: [r, g, b], alpha: a / 255, css: bg };
      });
      expect(overlay.rgb, `màu nền ${overlay.css}`).toEqual([0, 0, 0]);
      expect(overlay.alpha).toBeGreaterThanOrEqual(0.9);
      await expect(page.locator(`${LB} [data-season-slot], ${LB} [data-season-part]`)).toHaveCount(
        0,
      );

      // Không lớp nào đè lên ảnh (tuyết, nút chat ...)
      const topmostInside = await page.evaluate(() => {
        const frame = document.querySelector('[data-active="true"] [data-frame]') as HTMLElement;
        const r = frame.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return el?.closest("[data-lightbox]") !== null;
      });
      expect(topmostInside).toBe(true);

      // Toast bị ẩn khi khung mở (SITE_FX; chỉ kiểm khi Toaster đã mount)
      if (combo.fx) {
        const toaster = page.locator("[data-sonner-toaster]");
        if ((await toaster.count()) > 0) {
          await expect(toaster.first()).toHaveCSS("visibility", "hidden");
          await page.keyboard.press("Escape");
          await expect(page.locator(LB)).toHaveCount(0);
          await expect(toaster.first()).toHaveCSS("visibility", "visible");
          await openLightbox(page);
        }
      }

      expect(await axeSerious(page)).toEqual([]);
      await page.keyboard.press("+");
      await page.keyboard.press("ArrowRight");
      await expect(counter(page)).toHaveText("2 / 4");
      await page.keyboard.press("Escape");
      await expect(page.locator(LB)).toHaveCount(0);
      await context.close();
    });
  }
});

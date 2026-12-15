import { expect, test, type Page } from "@playwright/test";
import {
  VENUE_SLUG,
  axeSerious,
  boxOf,
  expectNoHorizontalScroll,
  expectNoNoelShift,
  openSeasonPage,
  overlaps,
  pseudo,
  pseudoBox,
  settle,
  type SeasonSetup,
} from "./season-support";

// ui-polish-2 (FE-15): bảng giá, bố cục /venues/[slug], thẻ cụm sân. Công khai, không đăng nhập.
// Ma trận: { OFF, TOGGLE, SITE, SITE_FX } x { Sáng, Tối } = 8 lần mở cho mỗi kịch bản (OFF và TOGGLE là
// "mặc định": không trang trí Noel). KHÔNG chạy cục bộ: chỉ chạy ở CI (xem docs/testing.md).

type Combo = { name: string; setup: SeasonSetup; noel: boolean };
const COMBOS: Combo[] = [
  ...[false, true].flatMap((dark) => [
    { name: `OFF ${dark ? "Tối" : "Sáng"}`, setup: { mode: "OFF" as const, dark }, noel: false },
    {
      name: `TOGGLE ${dark ? "Tối" : "Sáng"}`,
      setup: { scope: "TOGGLE" as const, dark },
      noel: false,
    },
    { name: `SITE ${dark ? "Tối" : "Sáng"}`, setup: { scope: "SITE" as const, dark }, noel: true },
    {
      name: `SITE_FX ${dark ? "Tối" : "Sáng"}`,
      setup: { scope: "SITE_FX" as const, dark },
      noel: true,
    },
  ]),
];

const VENUE_PATH = `/venues/${VENUE_SLUG}`;
const FRAME = '[data-season-slot="price-table"]:visible';

async function openVenue(page: Page) {
  await page.goto(VENUE_PATH);
  await expect(page.locator(FRAME).first()).toBeVisible();
  await settle(page);
}

test.describe("US-01 Bảng giá (8 tổ hợp)", () => {
  for (const combo of COMBOS) {
    test(`${combo.name}: thẻ nhóm, hàng >= 44px, giá >= 18px, nhãn quanh năm, viền / ruy băng theo mùa`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, combo.setup);
      await openVenue(page);

      const frame = page.locator(FRAME).first();
      await expect(frame.locator("article h3").first()).toBeVisible();
      // Hàng giá cao >= 44px, giá cỡ >= 18px
      const row = frame.locator("li", { has: page.locator("[data-price-amount]") }).first();
      const rowHeight = await row.evaluate((el) => el.getBoundingClientRect().height);
      expect(rowHeight).toBeGreaterThanOrEqual(44);
      const price = frame.locator("[data-price-amount]").first();
      expect(
        await price.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
      ).toBeGreaterThanOrEqual(18);

      // Nhãn "Cao điểm" / "Giá tốt" là chữ thật, hiện ở MỌI tổ hợp (Q6)
      const peak = frame.locator('[data-price-tier="peak"]').first();
      const value = frame.locator('[data-price-tier="value"]').first();
      await expect(peak).toHaveText("Cao điểm");
      await expect(value).toHaveText("Giá tốt");

      // Viền kẹo gậy chỉ ở SITE / SITE_FX; ruy băng (clip-path) chỉ ở Noel
      const border = await pseudo(page, '[data-season-slot="price-table"]', "::before", "content");
      const clip = await peak.evaluate((el) => getComputedStyle(el).clipPath);
      if (combo.noel) {
        expect(border, combo.name).not.toMatch(/^(none|normal)$/);
        expect(clip, combo.name).not.toBe("none");
        // Viền (padding 3px của ::before) không chồng lên chữ: khung có đệm >= 8px
        const padding = await frame.evaluate((el) =>
          Number.parseFloat(getComputedStyle(el).paddingLeft),
        );
        expect(padding).toBeGreaterThanOrEqual(8);
        const borderBox = await pseudoBox(page, '[data-season-slot="price-table"]', "::before");
        const priceBox = await boxOf(page, `${FRAME} [data-price-amount]`);
        expect(borderBox).not.toBeNull();
        // Hộp ngoài của viền chứa chữ; chữ nằm lọt trong, cách mép >= 3px (độ dày viền)
        expect(priceBox!.left - borderBox!.left).toBeGreaterThanOrEqual(3);
      } else {
        expect(border, combo.name).toMatch(/^(none|normal)$/);
        expect(clip, combo.name).toBe("none");
      }
      await context.close();
    });
  }

  test("375px: không cuộn ngang, link Xem bảng giá nhảy tới #bang-gia, axe sạch (Sáng / Tối, mặc định / SITE_FX)", async ({
    browser,
  }) => {
    for (const setup of [
      { scope: "TOGGLE" as const },
      { scope: "SITE_FX" as const, dark: true },
    ] satisfies SeasonSetup[]) {
      const { page, context } = await openSeasonPage(browser, {
        ...setup,
        width: 375,
        height: 812,
      });
      await openVenue(page);
      await expectNoHorizontalScroll(page, "bảng giá 375px");
      const link = page.getByRole("link", { name: "Xem bảng giá" });
      await expect(link).toBeVisible();
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await link.click();
      await expect
        .poll(() =>
          page.locator("#bang-gia").evaluate((el) => {
            const top = el.getBoundingClientRect().top;
            return top >= -1 && top < window.innerHeight;
          }),
        )
        .toBe(true);
      expect(await axeSerious(page)).toEqual([]);
      await context.close();
    }
  });

  test("1280px: bảng giá dính ở cột phải, không còn link Xem bảng giá, trang không cuộn ngang", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "TOGGLE" });
    await openVenue(page);
    await expect(page.getByRole("link", { name: "Xem bảng giá" })).toBeHidden();
    const position = await page
      .locator("#bang-gia")
      .evaluate((el) => getComputedStyle(el.parentElement as Element).position);
    expect(position).toBe("sticky");
    // Cột phải nằm bên phải lưới giờ
    const grid = await page.locator('[data-tour="venue-slot-grid"]').first().boundingBox();
    const column = await page.locator("#bang-gia").boundingBox();
    expect(column!.x).toBeGreaterThan(grid!.x + grid!.width - 1);
    await expectNoHorizontalScroll(page, "bảng giá 1280px");
    expect(await axeSerious(page)).toEqual([]);
    await context.close();
  });

  test("640-1023px: thẻ nhóm xếp cạnh nhau khi khối đủ rộng (container query), 375px xếp dọc", async ({
    browser,
  }) => {
    const wide = await openSeasonPage(browser, { scope: "TOGGLE", width: 800, height: 900 });
    await openVenue(wide.page);
    const groups = wide.page.locator(`${FRAME} article`);
    expect(await groups.count()).toBeGreaterThanOrEqual(2);
    const [first, second] = [await groups.nth(0).boundingBox(), await groups.nth(1).boundingBox()];
    expect(Math.abs(first!.y - second!.y), "cạnh nhau: cùng hàng").toBeLessThan(2);
    await wide.context.close();

    const narrow = await openSeasonPage(browser, { scope: "TOGGLE", width: 375, height: 812 });
    await openVenue(narrow.page);
    const stacked = narrow.page.locator(`${FRAME} article`);
    expect(await stacked.count()).toBeGreaterThanOrEqual(2);
    const [top, bottom] = [await stacked.nth(0).boundingBox(), await stacked.nth(1).boundingBox()];
    expect(bottom!.y).toBeGreaterThan(top!.y + top!.height - 1);
    await narrow.context.close();
  });

  test("đổi sân bằng bộ chọn trong khối bảng giá thì lưới giờ đổi theo và ngược lại (375px)", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "TOGGLE",
      width: 375,
      height: 812,
    });
    await openVenue(page);
    const pricePicker = page.getByRole("radiogroup", { name: "Chọn sân xem bảng giá" });
    const gridPicker = page.getByRole("radiogroup", { name: "Chọn sân con" });
    await expect(pricePicker).toBeVisible();
    await expect(gridPicker).toBeVisible();
    const second = (await pricePicker.getByRole("radio").nth(1).textContent())!.trim();

    await pricePicker.getByRole("radio", { name: second }).click();
    await expect(gridPicker.getByRole("radio", { name: second })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(
      page.getByRole("heading", { level: 2, name: `Bảng giá · ${second}` }),
    ).toBeVisible();

    const first = (await gridPicker.getByRole("radio").first().textContent())!.trim();
    await gridPicker.getByRole("radio", { name: first }).click();
    await expect(pricePicker.getByRole("radio", { name: first })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(
      page.getByRole("heading", { level: 2, name: `Bảng giá · ${first}` }),
    ).toBeVisible();
    // Phím ← → trên bộ chọn bảng giá không làm mất focus
    await pricePicker.getByRole("radio", { name: first }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(pricePicker.getByRole("radio", { name: second })).toBeFocused();
    await context.close();
  });

  test("CLS không do Noel: tải trang + đổi sân (mặc định và SITE_FX)", async ({ browser }) => {
    for (const setup of [{ scope: "TOGGLE" as const }, { scope: "SITE_FX" as const }]) {
      const { page, context } = await openSeasonPage(browser, {
        ...setup,
        width: 375,
        height: 812,
      });
      await expectNoNoelShift(page, `bảng giá ${setup.scope}`, async () => {
        await page.goto(VENUE_PATH);
        await expect(page.locator(FRAME).first()).toBeVisible();
        const picker = page.getByRole("radiogroup", { name: "Chọn sân xem bảng giá" });
        await expect(picker).toBeVisible();
        await picker.getByRole("radio").nth(1).click();
      });
      await context.close();
    }
  });
});

test.describe("US-02 Thẻ cụm sân", () => {
  const PAGES = ["/", "/venues"] as const;

  for (const combo of COMBOS) {
    test(`${combo.name}: mũ chỉ ở Noel và không chồng tên / giá / chip / nhãn tối nay`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { ...combo.setup, width: 1280 });
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page.locator('[data-tour="venue-card"]').first()).toBeVisible();
        await settle(page);
        const card = '[data-season-slot="venue-card"]';
        const content = await pseudo(page, card, "::before", "content");
        if (!combo.noel) {
          expect(content, `${combo.name} ${path}`).toMatch(/^(none|normal)$/);
          continue;
        }
        const hat = await pseudoBox(page, card, "::before");
        expect(hat, `${path} có mũ`).not.toBeNull();
        for (const selector of [
          `${card} h3 a`,
          `${card} [data-venue-price]`,
          `${card} ul[aria-label="Môn"]`,
          `${card} [data-tonight]`,
        ]) {
          // Phần tử có thể không có (ví dụ thẻ không có nhãn tối nay): bỏ qua ngay, vì
          // `locator.evaluate` trong `boxOf` sẽ chờ phần tử tới hết thời gian của test.
          if ((await page.locator(selector).count()) === 0) continue;
          const box = await boxOf(page, selector);
          if (box) expect(overlaps(hat!, box), `${path}: mũ chồng ${selector}`).toBe(false);
        }
      }
      await context.close();
    });
  }

  test("rê chuột: nhấc <= 4px, ảnh phóng <= 1,05, trong <= 0,3 s; một link duy nhất, tên đọc = tên cụm", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, { scope: "TOGGLE" });
    await page.goto("/venues");
    // Chọn thẻ có ảnh để kiểm được hiệu ứng phóng ảnh
    const article = page
      .locator('[data-tour="venue-card"]')
      .filter({ has: page.locator("img") })
      .first();
    await expect(article).toBeVisible();
    await settle(page);
    const links = article.getByRole("link");
    await expect(links).toHaveCount(1);
    const name = (await article.locator("h3").textContent())!.trim();
    await expect(links.first()).toHaveAccessibleName(name);

    const duration = await article.evaluate((el) =>
      Math.max(
        ...getComputedStyle(el)
          .transitionDuration.split(",")
          .map((v) => Number.parseFloat(v)),
      ),
    );
    expect(duration).toBeLessThanOrEqual(0.3);
    await article.hover();
    const liftY = () =>
      article.evaluate((el) =>
        Math.abs(Number.parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "0")),
      );
    // Chờ transition (<= 0,3 s) chạy xong thay vì ngủ cố định
    await expect.poll(liftY).toBeGreaterThan(0);
    await expect.poll(liftY).toBeLessThanOrEqual(4);
    const img = article.locator("img").first();
    const imgScale = () => img.evaluate((el) => Number.parseFloat(getComputedStyle(el).scale));
    await expect.poll(imgScale).toBeGreaterThan(1);
    expect(await imgScale()).toBeLessThanOrEqual(1.05);
    await context.close();
  });

  test("giảm chuyển động: thẻ không nhấc, không transition; bảng giá không mờ dần", async ({
    browser,
  }) => {
    const { page, context } = await openSeasonPage(browser, {
      scope: "TOGGLE",
      reducedMotion: true,
    });
    await page.goto("/venues");
    const article = page.locator('[data-tour="venue-card"]').first();
    await expect(article).toBeVisible();
    await article.hover();
    // Không có gì để chờ (không transition): đọc ngay sau khi rê chuột đã xử lý
    await expect
      .poll(() => article.evaluate((el) => getComputedStyle(el).translate))
      .toMatch(/^(none|0px( 0px)?)$/);
    // `motion-reduce:transition-none` đặt transition-property: none (độ dài 0,3 s còn lại vô hại)
    expect(await article.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe("none");

    await page.goto(VENUE_PATH);
    const frame = page.locator(FRAME).first();
    await expect(frame).toBeVisible();
    // Đổi sân bằng bộ chọn: bảng giá cũng không mờ dần khi giảm chuyển động
    const picker = page.getByRole("radiogroup", { name: "Chọn sân xem bảng giá" });
    await expect(picker).toBeVisible();
    await picker.getByRole("radio").nth(1).click();
    await expect(frame).toBeVisible();
    expect(await frame.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    expect(await frame.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    await context.close();
  });

  test("CLS không do Noel: tải /, /venues và rê chuột thẻ (mặc định và SITE_FX)", async ({
    browser,
  }) => {
    for (const setup of [{ scope: "TOGGLE" as const }, { scope: "SITE_FX" as const }]) {
      for (const path of PAGES) {
        const { page, context } = await openSeasonPage(browser, {
          ...setup,
          width: 375,
          height: 812,
        });
        await expectNoNoelShift(page, `${path} ${setup.scope}`, async () => {
          await page.goto(path);
          await expect(page.locator('[data-tour="venue-card"]').first()).toBeVisible();
          await page.locator('[data-tour="venue-card"]').first().hover();
        });
        await expectNoHorizontalScroll(page, `${path} 375px`);
        expect(await axeSerious(page)).toEqual([]);
        await context.close();
      }
    }
  });
});

test.describe("SEO không đổi (BR-02)", () => {
  test("HTML không chạy JS: bảng giá của mọi sân, đúng 1 h1, JSON-LD giữ tên + địa chỉ", async ({
    request,
  }) => {
    const api = await request.get(`/api/venues/${VENUE_SLUG}`);
    expect(api.status()).toBe(200);
    const venue = (
      (await api.json()) as {
        data: { name: string; address: string; courts: { name: string }[] };
      }
    ).data;

    const response = await request.get(VENUE_PATH);
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect([...body.matchAll(/<h1[\s>]/g)]).toHaveLength(1);
    // Bảng giá của MỌI sân có trong HTML; chỉ 1 khối không hidden
    const groups = [
      ...body.matchAll(/<div[^>]*role="group"[^>]*aria-label="Bảng giá [^"]*"[^>]*>/g),
    ];
    expect(groups).toHaveLength(venue.courts.length);
    expect(groups.filter(([tag]) => !/\shidden(=|\s|>)/.test(tag))).toHaveLength(1);
    expect(body).toContain('id="bang-gia"');
    expect(body).toContain('data-tour="venue-price-table"');
    // JSON-LD: tên + địa chỉ không đổi
    const ld = [...body.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1])
      .join("\n");
    expect(ld).toContain(JSON.stringify(venue.name).slice(1, -1));
    expect(ld).toContain(JSON.stringify(venue.address).slice(1, -1));
  });
});

// TC-1324 (QA): tuyết đọng góc ảnh thẻ cụm sân chỉ có ở Noel (SITE / SITE_FX) VÀ chế độ Tối;
// OFF / TOGGLE và Noel Sáng không có. Lưới /venues không chừa chỗ mũ ở OFF / TOGGLE.
test.describe("US-02 Tuyết đọng góc ảnh thẻ (chỉ Noel Tối)", () => {
  for (const combo of COMBOS) {
    test(`${combo.name}: tuyết góc ảnh ${combo.noel && combo.setup.dark ? "có" : "không có"}`, async ({
      browser,
    }) => {
      const { page, context } = await openSeasonPage(browser, { ...combo.setup, width: 1280 });
      for (const path of ["/", "/venues"]) {
        await page.goto(path);
        await expect(page.locator('[data-tour="venue-card"]').first()).toBeVisible();
        await settle(page);
        const after = await pseudo(page, '[data-season-slot="venue-cover"]', "::after", "content");
        const hasSnow = after !== "none" && after !== "normal";
        expect(hasSnow, `${combo.name} ${path}`).toBe(combo.noel && Boolean(combo.setup.dark));
      }
      if (!combo.noel) {
        await page.goto("/venues");
        await settle(page);
        const paddingTop = await page
          .locator('[data-season-slot="venue-grid"]')
          .first()
          .evaluate((el) => getComputedStyle(el).paddingTop);
        expect(paddingTop, `${combo.name} lưới không chừa chỗ mũ`).toBe("0px");
      }
      await context.close();
    });
  }
});

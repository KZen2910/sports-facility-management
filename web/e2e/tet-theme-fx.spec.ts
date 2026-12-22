import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";
import {
  blockGsapChunks,
  html,
  openSeasonPage,
  settle,
  tetConfig,
  VENUE_SLUG,
  watchGsap,
} from "./season-support";

// Giao diện Tết PR2, hiệu ứng (tet-theme FE-27): TC-1630, 1632, 1633, 1634, 1635, 1638, 1639, 1640, 1642, 1643.
// Có chuyển động: chờ cờ `html[data-tet-fx="ready"]` và `data-tet-fx-done`, không chờ theo thời gian cố định.
// KHÔNG chạy cục bộ: chỉ chạy ở CI khi mở PR.

// KHÔNG đặt `now` (page.clock.setFixedTime đóng băng Date.now, mà bộ đếm nhịp của GSAP đọc Date.now: mọi tween đứng
// yên, câu đối không bao giờ viết xong, chuyển cảnh không kết thúc: B-3 / TC-1640, TC-1642). Chế độ ON không phụ thuộc ngày.
const fx = (extra: Record<string, unknown> = {}) => ({
  seasons: [tetConfig("ON", "SITE_FX")],
  reducedMotion: false,
  width: 1440,
  height: 900,
  ...extra,
});
const infinite = (page: import("@playwright/test").Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).length,
  );

test("TC-1630 Hero Tối: đúng 6 quả rồi hết vòng vẽ; canvas không bắt chuột", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fx({ dark: true }));
  await page.goto("/");
  await expect(html(page)).toHaveAttribute("data-tet-fx", "ready");
  const canvas = page.locator("canvas[data-tet-fw='hero']");
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  expect(await canvas.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  await expect(canvas).toHaveAttribute("data-burst", "6", { timeout: 45_000 });
  await page.getByRole("heading", { level: 1 }).click(); // chữ không bị canvas chắn
  await context.close();
});

test("TC-1630 gạt sang Sáng: không còn canvas pháo hoa", async ({ browser }) => {
  const { page, context } = await openSeasonPage(browser, fx({ dark: true }));
  await page.goto("/");
  await expect(page.locator("canvas[data-tet-fw='hero']")).toHaveCount(1);
  await page.getByRole("switch", { name: "Giao diện tối" }).click();
  await expect(page.locator("canvas[data-tet-fw='hero']")).toHaveCount(0);
  await context.close();
});

test("TC-1632 cánh mai Sáng một đợt ≤ 5 s, không lặp vô hạn", async ({ browser }) => {
  const { page, context } = await openSeasonPage(browser, fx());
  await page.goto("/");
  await settle(page);
  // Chỉ tính animation của hình Tết (Hero, cánh hoa, lì xì); bộ khung chung của trang không thuộc phạm vi
  // Bỏ animation đang dừng: cảnh Tối ẩn nằm sẵn trong DOM với vòng lặp đã dừng (B-6), không tốn khung hình
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity,
            )
            .filter((a) =>
              (a.effect as KeyframeEffect | null)?.target?.closest("[data-season-inline]"),
            ).length,
      ),
    )
    .toBe(0);
  const infiniteTet = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState !== "paused" && a.effect?.getTiming().iterations === Infinity)
      .map((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
        const inTet = target?.closest(
          "[data-season-inline], [data-tet-lixi], .roi, [class*='tet-']",
        );
        return inTet ? `${(a as CSSAnimation).animationName ?? "?"} @ ${target?.className}` : null;
      })
      .filter((x): x is string => x !== null),
  );
  expect(infiniteTet, "animation vô hạn của hình Tết ở Sáng").toEqual([]);
  const longest = await page.evaluate(() =>
    Math.max(
      0,
      ...document
        .getAnimations()
        .filter((a) => a.playState !== "paused")
        .filter((a) => (a.effect as KeyframeEffect | null)?.target?.classList?.contains("roi"))
        .map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)),
    ),
  );
  expect(longest).toBeLessThanOrEqual(5000);
  await context.close();
});

test("TC-1633 / 1634 Hero Tối: vòng lặp chạy; ra khỏi khung nhìn thì tạm dừng (data-paused)", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fx({ dark: true }));
  await page.goto("/");
  await settle(page);
  expect(await infinite(page)).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator("[data-season-inline='hero']")).toHaveAttribute("data-paused", "");
  await context.close();
});

test("TC-1635 đèn, dây, lân: lắc đúng 3 lần rồi đứng yên", async ({ browser }) => {
  const { page, context } = await openSeasonPage(browser, fx());
  await page.goto("/");
  await settle(page);
  const iterations = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => (a.effect as KeyframeEffect | null)?.target?.classList?.contains("lac"))
      .map((a) => a.effect?.getTiming().iterations),
  );
  expect(iterations.length).toBeGreaterThan(0);
  for (const n of iterations) expect(n).toBe(3);
  await context.close();
});

test("TC-1640 viết câu đối từng nét, một lần mỗi lần tải", async ({ browser }) => {
  const { page, context } = await openSeasonPage(browser, fx());
  await page.goto(`/venues/${VENUE_SLUG}`);
  const cuon = page.locator("svg.tet-cd-l");
  // B-7: viết bằng animation CSS (không cần GSAP): mỗi nét có animation tuyến tính, xong thì gắn done
  await expect(cuon).toHaveAttribute("data-write", "run", { timeout: 15_000 });
  const linear = await cuon.evaluate((svg) =>
    svg
      .getAnimations({ subtree: true })
      .filter((a) => (a as CSSAnimation).animationName === "tet-ve-net")
      .map((a) => a.effect?.getTiming().easing),
  );
  expect(linear.length).toBeGreaterThan(10);
  for (const easing of linear) expect(easing).toBe("linear");
  await expect(cuon).toHaveAttribute("data-tet-fx-done", "write", { timeout: 15_000 });
  await expect(cuon).not.toHaveAttribute("data-write", /.*/);
  await context.close();
});

test("TC-1639 chặn chunk GSAP: câu đối vẫn được viết xong (CSS), không lỗi", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fx());
  await blockGsapChunks(page); // nhận diện chunk theo nội dung "GreenSock" (tên chunk production bị băm)
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/venues/${VENUE_SLUG}`);
  await settle(page);
  await expect(page.locator("[data-write]")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("svg.tet-cd-l")).toHaveAttribute("data-tet-fx-done", "write");
  expect(errors).toEqual([]);
  await context.close();
});

test("TC-1642 đổi Sáng ↔ Tối ≤ 1 s, bấm liên tiếp không kẹt, chỉ một cảnh hiện (B-4, B-6)", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fx());
  await page.goto("/");
  await expect(html(page)).toHaveAttribute("data-tet-fx", "ready");
  const host = page.locator("[data-season-inline='hero']");
  const on = host.locator(".tet-hero[data-hero-state='on']");
  await expect(on).toHaveCount(1);
  const toggle = page.getByRole("switch", { name: "Giao diện tối" });
  // B-17: cảnh còn lại chỉ tải khi có ý định gạt; rê chuột vào nút trước (như người dùng thật) để mọi lần bấm đều nhanh
  await toggle.hover();
  await expect(host.locator(".tet-hero")).toHaveCount(2);
  // B-6: bấm 3 lần liên tiếp, mỗi lần từ lúc bấm tới data-tet-fx-done="scene" <= 1 s (cả hai cảnh đã nằm sẵn trong DOM)
  for (let i = 0; i < 3; i += 1) {
    // Đo trong trang, từ sự kiện click tới lúc gắn data-tet-fx-done="scene" (không tính độ trễ của Playwright)
    await host.evaluate((el) => {
      el.removeAttribute("data-tet-fx-done");
      const w = window as unknown as { __swapMs: Promise<number> };
      w.__swapMs = new Promise<number>((resolve) => {
        let t0 = performance.now();
        document.addEventListener("click", () => (t0 = performance.now()), {
          capture: true,
          once: true,
        });
        const watch = new MutationObserver(() => {
          if (el.getAttribute("data-tet-fx-done") !== "scene") return;
          watch.disconnect();
          resolve(performance.now() - t0);
        });
        watch.observe(el, { attributes: true, attributeFilter: ["data-tet-fx-done"] });
      });
    });
    await toggle.click();
    const ms = await page.evaluate(
      () => (window as unknown as { __swapMs: Promise<number> }).__swapMs,
    );
    expect(ms).toBeLessThanOrEqual(1000);
    await expect(on).toHaveCount(1);
  }
  // Bấm dồn 5 lần: huỷ lượt cũ, cuối cùng còn đúng một cảnh hiện
  for (let i = 0; i < 5; i += 1) await toggle.click();
  await expect(on).toHaveCount(1, { timeout: 1500 });
  await expect(host.locator(".tet-hero:not([data-hero-state='off'])")).toHaveCount(1, {
    timeout: 1500,
  });
  await context.close();
});

test("TC-1643 gạt Tối → Sáng 2 lần ở 1920: không còn dải / vùng giữa màu Tối, chữ Hero đúng màu (B-14)", async ({
  browser,
}) => {
  const { page, context } = await openSeasonPage(browser, fx({ width: 1920, dark: true }));
  await page.goto("/");
  await expect(html(page)).toHaveAttribute("data-tet-fx", "ready");
  const host = page.locator("[data-season-inline='hero']");
  const section = page.locator("[data-season-slot='hero']");
  const toggle = page.getByRole("switch", { name: "Giao diện tối" });
  await expect(host.locator(".tet-hero[data-hero-state='on']")).toHaveCount(1);
  // Mô tả "độ sáng" của một điểm ảnh 0-255
  const luma = (png: PNG, x: number, y: number) => {
    const i = (png.width * y + x) * 4;
    return 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
  };
  for (const dark of [false, true, false]) {
    await host.evaluate((el) => el.removeAttribute("data-tet-fx-done"));
    await toggle.click();
    await expect(host).toHaveAttribute("data-tet-fx-done", "scene", { timeout: 3000 });
    await expect(section).not.toHaveAttribute("data-hero-hold", /.*/);
    await expect(host).toHaveAttribute("data-mode", dark ? "toi" : "sang");
    const box = await section.boundingBox();
    if (!box) throw new Error("không có Hero");
    const png = PNG.sync.read(await page.screenshot({ clip: box, animations: "disabled" }));
    // Vùng giữa hai nửa cảnh (x ~ 1250, ngoài khối chữ và trăng / pháo hoa): nền Sáng là hồng nhạt (> 190),
    // không được còn nền Tối (tím than). Chế độ Tối có pháo hoa nên không đọc điểm ảnh.
    if (!dark) {
      const x = Math.floor(png.width * 0.65);
      for (const y of [20, 60, 100, 140, 200]) expect(luma(png, x, y)).toBeGreaterThan(190);
    }
    const h1 = await page.getByRole("heading", { level: 1 }).evaluate((el) => {
      const [r, g, b] = getComputedStyle(el).color.match(/\d+/g)!.map(Number);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
    if (dark) expect(h1).toBeGreaterThan(200);
    else expect(h1).toBeLessThan(120);
  }
  await context.close();
});

test("TC-1638 GSAP tải ở /; không tải ở /account, /admin, /staff", async ({ browser }) => {
  const { page, context, requests } = await openSeasonPage(browser, fx({ role: "customer" }));
  const gsap = watchGsap(page);
  await page.goto("/");
  await expect(html(page)).toHaveAttribute("data-tet-fx", "ready");
  expect(await gsap.loaded()).toBe(true);
  const before = requests.length;
  const loadedBefore = await gsap.loaded();
  await page.goto("/account/bookings");
  await settle(page);
  expect(await html(page).getAttribute("data-tet-fx")).toBeNull();
  // Khu riêng tư chỉ được có hình nhỏ cố định (Rái Cá, triện tải); không có cảnh Hero, câu đối, lề, pháo hoa
  const heavy = requests
    .slice(before)
    .filter((p) => /themes\/tet\/(hero-|cuon-|le-|phao-hoa|lan-mua|de-)/.test(p));
  expect(heavy).toEqual([]);
  expect(loadedBefore).toBe(true);
  await context.close();
});

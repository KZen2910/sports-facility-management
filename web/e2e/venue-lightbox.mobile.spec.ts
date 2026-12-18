import { expect, test } from "@playwright/test";
import { axeSerious, boxOf, expectNoHorizontalScroll } from "./season-support";
import {
  LB,
  counter,
  openLightbox,
  openVenue,
  photoButtons,
  pointerDown,
  pointerMove,
  pointerUp,
  scaleOf,
  settledScale,
  touchDoubleTap,
  touchSwipe,
  waitMotionDone,
} from "./venue-lightbox-support";

// venue-lightbox (FE-10): 375px, cử chỉ cảm ứng bằng pointer giả (dispatchEvent). Chụm thật của trình duyệt
// (visualViewport) không giả được trong Playwright: kiểm tay trên Android Chrome / iOS Safari (TC-1497).
// KHÔNG chạy cục bộ: chỉ chạy ở CI.

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test.describe("Khung xem ở 375px", () => {
  test("TC-1429, TC-1481: không cuộn ngang; nút >= 44px; counter và Đóng ở dải trên; ảnh rộng bằng khung nhìn; axe sạch", async ({
    page,
  }) => {
    await openVenue(page);
    await openLightbox(page);
    await expectNoHorizontalScroll(page, "khung xem 375px");
    const buttons = page.locator(`${LB} button`);
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < count; i++) {
      const box = await buttons.nth(i).boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const counterBox = await counter(page).boundingBox();
    const closeBox = await page
      .locator(LB)
      .getByRole("button", { name: "Đóng", exact: true })
      .boundingBox();
    expect(counterBox!.y).toBeLessThan(64);
    expect(closeBox!.y).toBeLessThan(64);
    const frame = await boxOf(page, '[data-active="true"] [data-frame]');
    expect(frame!.right - frame!.left).toBeGreaterThanOrEqual(374);
    // Nút trái / phải ở dải dưới ảnh, không che ảnh (QB-4)
    const next = await page
      .locator(LB)
      .getByRole("button", { name: "Ảnh sau", exact: true })
      .boundingBox();
    expect(next!.y).toBeGreaterThanOrEqual(frame!.bottom - 1);
    expect(await axeSerious(page)).toEqual([]);
  });

  test("TC-1430: xoay ngang giữ ảnh đang xem, ảnh vừa khung, về 1x", async ({ page }) => {
    await openVenue(page);
    await openLightbox(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("+");
    await page.setViewportSize({ width: 812, height: 375 });
    await waitMotionDone(page);
    await expect(counter(page)).toHaveText("2 / 4");
    expect(await settledScale(page)).toBeCloseTo(1, 1);
    const frame = await boxOf(page, '[data-active="true"] [data-frame]');
    expect(frame!.bottom).toBeLessThanOrEqual(375);
    expect(frame!.right).toBeLessThanOrEqual(812);
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(counter(page)).toHaveText("2 / 4");
  });
});

test.describe("Cử chỉ cảm ứng", () => {
  test("TC-1426: vuốt trái 80px -> 2 / 4; 30px giữ; vuốt phải 80px -> 1 / 4", async ({ page }) => {
    await openVenue(page);
    await openLightbox(page);
    await touchSwipe(page, -80);
    await expect(counter(page)).toHaveText("2 / 4");
    await waitMotionDone(page);
    await touchSwipe(page, -30);
    await expect(counter(page)).toHaveText("2 / 4");
    await touchSwipe(page, 80);
    await expect(counter(page)).toHaveText("1 / 4");
  });

  test("TC-1449: chạm đúp -> 2x; chụm; đang 2x vuốt 120px không đổi ảnh; trang không bị phóng / cuộn", async ({
    page,
  }) => {
    await openVenue(page);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await openLightbox(page);
    await touchDoubleTap(page, 187, 300);
    expect(await settledScale(page)).toBeCloseTo(2, 1);
    await touchSwipe(page, -120);
    await expect(counter(page)).toHaveText("1 / 4");
    await touchDoubleTap(page, 187, 300);
    expect(await settledScale(page)).toBeCloseTo(1, 1);

    await pointerDown(page, { id: 1, x: 150, y: 300 });
    await pointerDown(page, { id: 2, x: 230, y: 300 });
    await pointerMove(page, { id: 2, x: 290, y: 300 });
    await expect.poll(() => scaleOf(page)).toBeGreaterThan(1);
    expect(await scaleOf(page)).toBeLessThanOrEqual(3);
    await pointerUp(page, { id: 2, x: 290, y: 300 });
    await pointerUp(page, { id: 1, x: 150, y: 300 });

    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  });

  test("TC-1473: Back đóng khung và ở lại trang", async ({ page }) => {
    await openVenue(page);
    const url = page.url();
    await openLightbox(page);
    await page.goBack();
    await expect(page.locator(LB)).toHaveCount(0);
    expect(page.url()).toBe(url);
    await expect(photoButtons(page).first()).toBeVisible();
  });
});

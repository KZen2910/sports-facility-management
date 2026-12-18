import { expect, type Page } from "@playwright/test";
import { VENUE_SLUG, settle } from "./season-support";

// Hỗ trợ cho venue-lightbox.spec.ts / venue-lightbox.mobile.spec.ts. Bài học CI: trong page.evaluate /
// locator.evaluate chỉ viết mã nội tuyến (không gọi hàm Node); locator đặt trong [data-lightbox] hoặc dùng
// exact; số thứ tự lấy qua [data-counter] (vùng role=status sr-only có câu gần giống).

export const VENUE_PATH = `/venues/${VENUE_SLUG}`;
export const LB = "[data-lightbox]";
export const photoButtons = (page: Page) => page.getByRole("button", { name: /^Xem ảnh lớn:/ });
export const counter = (page: Page) => page.locator("[data-counter]");

/** Chờ hiệu ứng mở / đóng / chuyển ảnh của khung xem xong (bỏ qua hiệu ứng lặp vô hạn như tuyết Noel). */
export async function waitMotionDone(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => {
      if (animation.playState !== "running") return true;
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return !(
        target instanceof Element &&
        target.closest('[data-lightbox], [data-slot="dialog-overlay"], [data-track], [data-zoom]')
      );
    }),
  );
}

export async function openVenue(page: Page) {
  await page.goto(VENUE_PATH);
  await expect(photoButtons(page).first()).toBeVisible();
  await settle(page);
}

export async function openLightbox(page: Page, nth = 0) {
  await photoButtons(page).nth(nth).click();
  await expect(page.locator(LB)).toBeVisible();
  await expect(counter(page)).toBeVisible();
  await waitMotionDone(page);
}

/** Mức phóng đang hiển thị của ảnh đang xem (matrix(a, ...) nội tuyến; "none" = 1). */
export const scaleOf = (page: Page) =>
  page.locator('[data-active="true"] [data-zoom]').evaluate((el) => {
    const m = /matrix\(([^,]+),/.exec(getComputedStyle(el).transform);
    return m ? Number(m[1]) : 1;
  });

export const translateXOf = (page: Page) =>
  page.locator('[data-active="true"] [data-zoom]').evaluate((el) => {
    const m = /matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*([^,]+),/.exec(getComputedStyle(el).transform);
    return m ? Number(m[1]) : 0;
  });

/** Chờ transition 200ms của phóng xong rồi đọc mức phóng. */
export async function settledScale(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => {
      if (animation.playState !== "running") return true;
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return !(target instanceof Element && target.closest("[data-zoom], [data-track]"));
    }),
  );
  return scaleOf(page);
}

type Pt = { id: number; x: number; y: number };
const base = (p: Pt) => ({
  pointerId: p.id,
  pointerType: "touch",
  isPrimary: p.id === 1,
  clientX: p.x,
  clientY: p.y,
  button: 0,
  bubbles: true,
  cancelable: true,
});
// Đích là khung ảnh đang xem (như ngón chạm thật lên ảnh): chạm đơn trên ảnh không đóng khung, nên chạm đúp
// chậm vì CI không bị coi là "bấm nền" và đóng sau 300ms.
const FRAME = `${LB} [data-active="true"] [data-frame]`;
export const pointerDown = (page: Page, p: Pt) =>
  page.locator(FRAME).dispatchEvent("pointerdown", base(p));
export const pointerMove = (page: Page, p: Pt) =>
  page.locator(FRAME).dispatchEvent("pointermove", base(p));
export const pointerUp = (page: Page, p: Pt) =>
  page.locator(FRAME).dispatchEvent("pointerup", base(p));

/** Vuốt ngang `dx` px bằng pointer cảm ứng. */
export async function touchSwipe(page: Page, dx: number, y = 300) {
  const x0 = 200;
  await pointerDown(page, { id: 1, x: x0, y });
  await pointerMove(page, { id: 1, x: x0 + dx / 2, y });
  await pointerMove(page, { id: 1, x: x0 + dx, y });
  await pointerUp(page, { id: 1, x: x0 + dx, y });
}

export async function touchDoubleTap(page: Page, x: number, y: number) {
  await pointerDown(page, { id: 1, x, y });
  await pointerUp(page, { id: 1, x, y });
  await pointerDown(page, { id: 1, x, y });
  await pointerUp(page, { id: 1, x, y });
}

import { describe, expect, it } from "vitest";
import { MENU_CONTENT_MOTION, MENU_ITEM_SIZE, MOTION_MS, REVEAL_MAX_STEPS } from "./motion";

describe("hằng chuyển động chung (BR-03)", () => {
  it("khớp bảng thời lượng của yêu cầu", () => {
    expect(MOTION_MS).toMatchObject({
      menuOpen: 150,
      menuClose: 100,
      drawerOpen: 250,
      drawerClose: 200,
      ballRoll: 500,
      progressDelay: 300,
      progressFade: 200,
      progressTimeout: 15000,
      revealDuration: 400,
      revealStagger: 60,
      sidebarText: 200,
    });
    expect(REVEAL_MAX_STEPS).toBe(5);
  });

  it("menu: mở 150ms, đóng 100ms, phóng 96%, trượt 6px, tắt khi giảm chuyển động", () => {
    expect(MENU_CONTENT_MOTION).toContain("data-open:duration-150");
    expect(MENU_CONTENT_MOTION).toContain("data-closed:duration-100");
    expect(MENU_CONTENT_MOTION).toContain("zoom-in-96");
    expect(MENU_CONTENT_MOTION).toContain("zoom-out-96");
    expect(MENU_CONTENT_MOTION).toContain("slide-in-from-top-[6px]");
    expect(MENU_CONTENT_MOTION).toContain("motion-reduce:data-open:animate-none");
    expect(MENU_CONTENT_MOTION).toContain("motion-reduce:data-closed:animate-none");
  });

  it("mục menu: 44px trên điện thoại, 36px từ 1024px", () => {
    expect(MENU_ITEM_SIZE).toContain("min-h-11");
    expect(MENU_ITEM_SIZE).toContain("lg:min-h-9");
  });
});

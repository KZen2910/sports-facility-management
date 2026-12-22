// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MASCOT_STATES } from "../types";
import { OtterBadge } from "./otter-badge";
import { OtterFlat } from "./otter-flat";

afterEach(cleanup);

// TC-1576: phần tử rỗng aria-hidden cho chủ đề Tết, theo từng trạng thái (CSS tet.css chọn hình theo data-state)
describe("TC-1576 Rái Cá chủ đề Tết", () => {
  it("OtterFlat có đúng một phần tử otter-tet aria-hidden, rỗng, mang data-state, ở cả 7 trạng thái", () => {
    expect(MASCOT_STATES).toHaveLength(7);
    for (const state of MASCOT_STATES) {
      const { container, unmount } = render(
        <OtterFlat
          state={state}
          liveRef={{ current: { talk: 0, gaze: null } }}
          reducedMotion
          theme="light"
        />,
      );
      const decos = container.querySelectorAll("[data-season-deco='otter-tet']");
      expect(decos, state).toHaveLength(1);
      expect(decos[0].getAttribute("aria-hidden")).toBe("true");
      expect(decos[0].getAttribute("data-state")).toBe(state);
      expect(decos[0].childElementCount).toBe(0);
      expect(decos[0].textContent).toBe("");
      unmount();
    }
  });

  // B-10: chuyển động chỉ do CSS theo data-state; reducedMotion bật thuộc tính data-still để CSS dừng hẳn
  it("B-10 data-still chỉ có khi giảm chuyển động (CSS dừng animation)", () => {
    const props = { state: "wave" as const, liveRef: { current: { talk: 0, gaze: null } } };
    const still = render(<OtterFlat {...props} reducedMotion theme="light" />);
    expect(
      still.container.querySelector("[data-season-deco='otter-tet']")!.hasAttribute("data-still"),
    ).toBe(true);
    still.unmount();
    const moving = render(<OtterFlat {...props} reducedMotion={false} theme="light" />);
    expect(
      moving.container.querySelector("[data-season-deco='otter-tet']")!.hasAttribute("data-still"),
    ).toBe(false);
  });

  it("OtterBadge có phần tử otter-tet aria-hidden, rỗng, data-state=badge; mặc định ẩn (hidden)", () => {
    const { container } = render(<OtterBadge />);
    const deco = container.querySelector("[data-season-deco='otter-tet']") as HTMLElement;
    expect(deco.getAttribute("aria-hidden")).toBe("true");
    expect(deco.getAttribute("data-state")).toBe("badge");
    expect(deco.className).toContain("hidden");
    expect(deco.childElementCount).toBe(0);
  });

  it("không có hình bóng, mũ, khăn hay hộp quà Noel mới do Tết thêm (phần Noel giữ nguyên thuộc tính)", () => {
    const { container } = render(<OtterBadge />);
    expect(container.querySelector("[data-season-deco*='noel']")).toBeNull();
    expect(container.querySelector("[data-season-deco*='bong']")).toBeNull();
  });
});

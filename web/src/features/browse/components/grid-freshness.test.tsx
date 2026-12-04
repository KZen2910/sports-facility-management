// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GridFreshness } from "./grid-freshness";

// realtime-slots TC-J10, J11: dòng nhỏ dưới lưới, giờ Asia/Ho_Chi_Minh, không phải vùng live.

afterEach(cleanup);
// 11:30Z = 18:30 giờ Việt Nam
const GENERATED = "2026-12-10T11:30:00.000Z";

describe("realtime-slots GridFreshness", () => {
  it.each([
    ["live", "Lịch tự cập nhật. Cập nhật lúc 18:30"],
    ["poll", "Lịch tự làm mới mỗi phút. Cập nhật lúc 18:30"],
    ["pending", "Cập nhật lúc 18:30"],
  ] as const)("TC-J10: %s → %s", (mode, text) => {
    render(<GridFreshness mode={mode} generatedAt={GENERATED} />);
    const line = screen.getByTestId("grid-freshness");
    expect(line.textContent).toBe(text);
    for (const attr of ["aria-live", "role", "aria-atomic"]) {
      expect(line.hasAttribute(attr)).toBe(false);
    }
  });

  it("TC-J11: không có real-time chỉ đổi chữ, không hộp lỗi, không toast", () => {
    const { container } = render(<GridFreshness mode="poll" generatedAt={GENERATED} />);
    expect(container.querySelector('[role="alert"], [role="status"], [aria-live]')).toBeNull();
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });
});

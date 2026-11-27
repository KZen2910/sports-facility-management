// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Logo } from "./logo";

describe("Logo", () => {
  afterEach(cleanup);

  it("chữ 'Đặt Sân' không gãy dòng", () => {
    const { getByText } = render(<Logo />);
    expect(getByText("Đặt Sân").className).toContain("whitespace-nowrap");
  });

  it("compact: 'Thể Thao' ẩn dưới 640px, mặc định luôn hiện", () => {
    const { getByText, rerender } = render(<Logo compact />);
    expect(getByText("Thể Thao").className).toContain("hidden sm:inline");
    rerender(<Logo />);
    expect(getByText("Thể Thao").className).not.toContain("hidden");
  });
});

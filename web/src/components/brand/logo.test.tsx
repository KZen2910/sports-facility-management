// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Logo } from "./logo";

describe("Logo", () => {
  afterEach(cleanup);

  it("chữ là text thật, biểu tượng aria-hidden", () => {
    const { getByText, container } = render(<Logo />);
    expect(getByText("sports-facility")).toBeTruthy();
    expect(getByText("management")).toBeTruthy();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("'sports-facility' một dòng (truncate); compact dưới 480px thành sr-only (chỉ còn biểu tượng)", () => {
    const { getByText, rerender } = render(<Logo compact />);
    expect(getByText("sports-facility").className).toContain("truncate");
    expect(getByText("sports-facility").className).toContain("max-[479px]:sr-only");
    rerender(<Logo />);
    expect(getByText("sports-facility").className).not.toContain("sr-only");
  });

  it("compact: 'management' chỉ còn cho trình đọc màn hình dưới 640px (không display:none), mặc định luôn hiện", () => {
    const { getByText, rerender } = render(<Logo compact />);
    expect(getByText("management").className).toContain("max-sm:sr-only");
    rerender(<Logo />);
    expect(getByText("management").className).not.toContain("sr-only");
  });

  it("khung data-season-slot=logo chỉ bọc biểu tượng, chữ là phần tử kề sau", () => {
    const { container } = render(<Logo />);
    const slot = container.querySelector('[data-season-slot="logo"]');
    expect(slot?.querySelector("svg")).toBeTruthy();
    expect(slot?.nextElementSibling?.textContent).toContain("sports-facility");
  });
});

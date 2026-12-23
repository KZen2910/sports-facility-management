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

  it("'sports-facility' một dòng (truncate), không gãy dòng cạnh menu tài khoản", () => {
    const { getByText } = render(<Logo compact />);
    expect(getByText("sports-facility").className).toContain("truncate");
  });

  it("compact: 'management' ẩn dưới 640px, mặc định luôn hiện", () => {
    const { getByText, rerender } = render(<Logo compact />);
    expect(getByText("management").className).toContain("hidden sm:block");
    rerender(<Logo />);
    expect(getByText("management").className).not.toContain("hidden");
  });

  it("khung data-season-slot=logo chỉ bọc biểu tượng, chữ là phần tử kề sau", () => {
    const { container } = render(<Logo />);
    const slot = container.querySelector('[data-season-slot="logo"]');
    expect(slot?.querySelector("svg")).toBeTruthy();
    expect(slot?.nextElementSibling?.textContent).toContain("sports-facility");
  });
});

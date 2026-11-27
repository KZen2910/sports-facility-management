// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MAIN_CONTENT_ID, SkipLink } from "./skip-link";

// Đợt 4, mục 4.7: link bỏ qua tới nội dung chính.

afterEach(cleanup);

describe("SkipLink", () => {
  it("trỏ tới #main và là link đầu tiên của trang", () => {
    render(
      <>
        <SkipLink />
        <nav>
          <a href="/">Trang chủ</a>
        </nav>
        <main id={MAIN_CONTENT_ID} tabIndex={-1} />
      </>,
    );
    const links = screen.getAllByRole("link");
    expect(links[0].textContent).toBe("Bỏ qua tới nội dung chính");
    expect(links[0].getAttribute("href")).toBe("#main");
    expect(document.getElementById(MAIN_CONTENT_ID)?.tagName).toBe("MAIN");
  });

  it("ẩn bằng sr-only, hiện khi focus", () => {
    render(<SkipLink />);
    const link = screen.getByRole("link");
    expect(link.className).toContain("sr-only");
    expect(link.className).toContain("focus:not-sr-only");
  });
});

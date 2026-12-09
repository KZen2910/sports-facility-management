// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ImportLink } from "./import-link";

afterEach(cleanup);

describe("TC-K29 ImportLink", () => {
  it("trỏ tới cụm đang chọn, vùng bấm ≥ 44px", () => {
    render(<ImportLink venueId={7} />);
    const link = screen.getByRole("link", { name: "Nhập từ Excel" });
    expect(link.getAttribute("href")).toBe("/admin/import?venueId=7");
    expect(link.className).toContain("h-11");
  });
  it("chưa chọn cụm → trang tự hỏi cụm", () => {
    render(<ImportLink venueId={null} />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/admin/import");
  });
});

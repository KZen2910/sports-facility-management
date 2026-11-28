// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdminPolicyLinks } from "./admin-policy-links";

// wave2 điểm 9: khu quản trị không có chân trang nhưng vẫn có link tới 3 trang chính sách.

afterEach(cleanup);

describe("AdminPolicyLinks", () => {
  it("3 link chính sách trong nav có tên, cao 44px", () => {
    render(<AdminPolicyLinks />);
    const links = within(screen.getByRole("navigation", { name: "Chính sách" })).getAllByRole(
      "link",
    );
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Chính sách bảo mật", "/chinh-sach-bao-mat"],
      ["Điều khoản sử dụng", "/dieu-khoan-su-dung"],
      ["Chính sách huỷ đơn", "/chinh-sach-huy-don"],
    ]);
    for (const link of links) expect(link.className).toContain("min-h-11");
  });
});

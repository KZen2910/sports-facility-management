// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerInfo } from "./customer-info";
import { PriceSummary } from "./price-summary";

// TC-537 (noel-nang-cao AC-04.3): móc cho minh họa Noel ở thẻ Chi phí và Thông tin liên hệ; chữ không đổi.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("thẻ Chi phí", () => {
  it("giữ móc cost + relative, chữ tiêu đề và gợi ý chọn sân không đổi", () => {
    const { container } = render(
      <PriceSummary
        state={{ kind: "no-court" }}
        date="2026-12-12"
        courtLabel={null}
        oldTotal={null}
      />,
    );
    const card = container.querySelector('[data-season-slot="cost"]') as HTMLElement;
    expect(card.className).toContain("relative");
    expect(screen.getByRole("heading", { name: "Chi phí" })).toBeTruthy();
    expect(screen.getByText("Chọn sân con")).toBeTruthy();
    expect(card.querySelector("[data-season-deco]")).toBeNull();
  });
});

describe("thẻ Thông tin liên hệ", () => {
  const user = { name: "Khách An", email: "an@example.com", phone: "0901234567" };

  it("có data-season-slot=contact + relative; chữ và thông tin không đổi", () => {
    const { container } = render(<CustomerInfo user={user} />);
    const card = container.querySelector('[data-season-slot="contact"]') as HTMLElement;
    expect(card.className).toContain("relative");
    expect(screen.getByRole("heading", { name: "Thông tin liên hệ" })).toBeTruthy();
    expect(card.textContent).toContain("Khách An");
    expect(card.textContent).toContain("an@example.com");
    expect(card.textContent).toContain("0901234567");
    expect(card.textContent).toContain("Nhân viên sân dùng thông tin này để liên hệ khi cần.");
  });

  it("thiếu số điện thoại vẫn hiện gợi ý thêm ở Hồ sơ", () => {
    render(<CustomerInfo user={{ ...user, phone: null }} />);
    const link = screen.getByRole("link", { name: "Thêm số điện thoại ở Hồ sơ" });
    expect(link.getAttribute("href")).toBe("/account");
  });
});

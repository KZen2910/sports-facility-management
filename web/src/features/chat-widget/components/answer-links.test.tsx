// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatLink } from "../answers/types";
import { AnswerLinks } from "./answer-links";

// Bấm <a href> trong jsdom sẽ gọi điều hướng thật ("Not implemented: navigation" trong log): chặn mặc định
// ở cấp document, các test vẫn kiểm được onClick và href.
const blockNavigation = (event: Event) => event.preventDefault();
beforeEach(() => document.addEventListener("click", blockNavigation));
afterEach(() => {
  document.removeEventListener("click", blockNavigation);
  cleanup();
});

describe("AnswerLinks (chat-widget TC-057, TC-060, TC-092)", () => {
  it("TC-057: link tới Đơn của tôi là <a href> nội bộ, không dựa vào dữ liệu đơn", () => {
    render(<AnswerLinks links={[{ label: "Mở Đơn của tôi", href: "/account/bookings" }]} />);
    const link = screen.getByRole("link", { name: /Mở Đơn của tôi/ });
    expect(link.getAttribute("href")).toBe("/account/bookings");
  });

  it("TC-092: bỏ link lạ, chỉ render link hợp lệ", () => {
    const links = [
      { label: "Hợp lệ", href: "/venues" },
      { label: "Lạ", href: "https://evil.com" },
      { label: "Admin", href: "/admin" },
    ] as unknown as ChatLink[];
    render(<AnswerLinks links={links} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("Lạ")).toBeNull();
  });

  it("tối đa 2 nút; rỗng thì không render gì", () => {
    const three = ["/venues", "/account/bookings", "/chinh-sach-huy-don"].map((href) => ({
      label: href,
      href,
    })) as unknown as ChatLink[];
    const { container, rerender } = render(<AnswerLinks links={three} />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    rerender(<AnswerLinks links={[]} />);
    expect(container.textContent).toBe("");
  });

  it("TC-060: bấm link gọi onNavigate (điện thoại đóng khung)", () => {
    const onNavigate = vi.fn();
    render(
      <AnswerLinks links={[{ label: "Tìm cụm sân", href: "/venues" }]} onNavigate={onNavigate} />,
    );
    fireEvent.click(screen.getByRole("link"));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});

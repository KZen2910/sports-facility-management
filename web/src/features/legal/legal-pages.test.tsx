// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Metadata } from "next";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it } from "vitest";
import CancellationPage, { metadata as cancellationMeta } from "@/app/chinh-sach-huy-don/page";
import PrivacyPage, { metadata as privacyMeta } from "@/app/chinh-sach-bao-mat/page";
import TermsPage, { metadata as termsMeta } from "@/app/dieu-khoan-su-dung/page";
import { LEGAL_PAGES, LEGAL_PAGE_LIST, type LegalPage } from "./pages";

// Bước 14: 3 trang pháp lý render đúng ngữ nghĩa (một h1, article, mục lục), có khối "dự án demo",
// metadata riêng (title, description, canonical, Open Graph) và nội dung khớp quy tắc nghiệp vụ.

afterEach(cleanup);

const CASES: [string, LegalPage, ComponentType, Metadata][] = [
  ["Chính sách bảo mật", LEGAL_PAGES.privacy, PrivacyPage, privacyMeta],
  ["Điều khoản sử dụng", LEGAL_PAGES.terms, TermsPage, termsMeta],
  ["Chính sách huỷ đơn", LEGAL_PAGES.cancellation, CancellationPage, cancellationMeta],
];

describe.each(CASES)("%s", (_name, page, Page, metadata) => {
  it("metadata riêng: title, description, canonical, Open Graph có ảnh", () => {
    expect(metadata.title).toBe(page.title);
    expect(metadata.description).toBe(page.description);
    expect(metadata.alternates?.canonical).toBe(page.href);
    const og = metadata.openGraph;
    expect(og?.url).toBe(page.href);
    expect(og?.images).toEqual([expect.objectContaining({ url: "/opengraph-image" })]);
  });

  it("một h1 trong article, ghi rõ dự án demo, mục lục trỏ đúng mục, link sang 2 trang còn lại", () => {
    const { container } = render(<Page />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0].textContent).toBe(page.title);
    expect(h1s[0].closest("article")).not.toBeNull();
    expect(container.textContent).toMatch(/dự án portfolio \/ bản demo/);
    expect(container.textContent).toMatch(/không đại diện cho tổ chức nào/);

    const toc = screen.getByRole("navigation", { name: "Mục lục" });
    for (const link of within(toc).getAllByRole("link")) {
      const id = link.getAttribute("href")?.slice(1) ?? "";
      expect(container.querySelector(`section#${id}`)).not.toBeNull();
    }

    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const other of LEGAL_PAGE_LIST.filter((p) => p.href !== page.href)) {
      expect(hrefs).toContain(other.href);
    }
  });
});

describe("nội dung khớp quy tắc", () => {
  it("bảo mật: dữ liệu thu thập, cookie httpOnly, email giao dịch, Sentry, thời gian lưu", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    for (const phrase of [
      "họ tên, email, số điện thoại",
      "httpOnly",
      "Sentry",
      "Email giao dịch",
    ]) {
      expect(text).toContain(phrase);
    }
    expect(screen.getByRole("heading", { name: /Thời gian lưu/ })).toBeDefined();
    expect(screen.getByRole("heading", { name: /Quyền của bạn/ })).toBeDefined();
  });

  it("bảo mật: dùng email để gửi mã đặt lại mật khẩu (forgot-password-otp TC-1093, BR-14)", () => {
    const { container } = render(<PrivacyPage />);
    const text = container.textContent ?? "";
    expect(text).toContain("quên mật khẩu");
    expect(text).toContain("mã đặt lại mật khẩu gồm 6 chữ số");
  });

  it("huỷ đơn: 24 giờ, chuỗi định kỳ, sân huỷ hộ kèm lý do, không thanh toán online", () => {
    const { container } = render(<CancellationPage />);
    const text = container.textContent ?? "";
    expect(text).toContain("ít nhất 24 giờ trước giờ bắt đầu chơi");
    expect(text).toContain("Huỷ cả chuỗi");
    expect(text).toContain("bắt buộc ghi lý do");
    expect(text).toContain("không có thanh toán online");
  });
});

describe("Chính sách bảo mật: trò chuyện với nhân viên (live-chat TC-257, BR-20)", () => {
  it("có mục 'Trò chuyện với nhân viên' đủ 3 ý: lưu 90 ngày, ai xem được, không gửi mật khẩu / thanh toán", () => {
    const { container } = render(<PrivacyPage />);
    const heading = screen.getByRole("heading", { name: /Trò chuyện với nhân viên/ });
    const section = heading.closest("section") as HTMLElement;
    expect(section).not.toBeNull();
    const text = section.textContent ?? "";
    expect(text).toContain("lưu 90 ngày");
    expect(text).toMatch(/nhân viên của cụm sân bạn nhắn tới và Quản lý/);
    expect(text).toMatch(/không gửi mật khẩu hoặc thông tin thanh toán/);
    // Mục lục trỏ tới mục mới; trang vẫn đúng một h1 và là bài viết
    const toc = screen.getByRole("navigation", { name: "Mục lục" });
    const ids = within(toc)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(ids).toContain(`#${section.id}`);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container.querySelector("article")).not.toBeNull();
  });

  it("các tham chiếu 'mục N' vẫn đúng sau khi thêm mục mới", () => {
    const { container } = render(<PrivacyPage />);
    const headings = [...container.querySelectorAll("section h2")].map((h) => h.textContent ?? "");
    const number = (title: string) => headings.findIndex((h) => h.includes(title)) + 1;
    const text = container.textContent ?? "";
    expect(text).toContain(`kênh liên hệ ở mục ${number("Liên hệ")}`);
    expect(text).toContain(`(mục ${number("Trò chuyện với nhân viên")})`);
    expect(text).toContain(`(mục ${number("Email giao dịch")})`);
  });
});

describe("Chính sách bảo mật: trợ lý AI (ai-assistant TC-111, BR-11)", () => {
  it("có mục 'Trợ lý AI Rái Cá': câu hỏi chuyển tới Anthropic, không lưu trên máy chủ, trong mục lục", () => {
    const { container } = render(<PrivacyPage />);
    const heading = screen.getByRole("heading", { name: /Trợ lý AI Rái Cá/ });
    const section = heading.closest("section") as HTMLElement;
    expect(section).not.toBeNull();
    const text = section.textContent ?? "";
    expect(text).toContain("chuyển tới Anthropic");
    expect(text).toMatch(/không lưu nội dung/);
    expect(text).toMatch(/không nhập mật khẩu hoặc thông tin thanh toán/);
    const toc = screen.getByRole("navigation", { name: "Mục lục" });
    const ids = within(toc)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(ids).toContain(`#${section.id}`);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // Mục "dữ liệu thu thập" nhắc tới đúng số mục của phần trợ lý AI
    const headings = [...container.querySelectorAll("section h2")].map((h) => h.textContent ?? "");
    const number = headings.findIndex((h) => h.includes("Trợ lý AI Rái Cá")) + 1;
    expect(container.textContent).toContain(`(mục ${number})`);
  });
});

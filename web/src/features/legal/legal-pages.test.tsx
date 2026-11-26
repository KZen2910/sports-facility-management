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

  it("huỷ đơn: 24 giờ, chuỗi định kỳ, sân huỷ hộ kèm lý do, không thanh toán online", () => {
    const { container } = render(<CancellationPage />);
    const text = container.textContent ?? "";
    expect(text).toContain("ít nhất 24 giờ trước giờ bắt đầu chơi");
    expect(text).toContain("Huỷ cả chuỗi");
    expect(text).toContain("bắt buộc ghi lý do");
    expect(text).toContain("không có thanh toán online");
  });
});

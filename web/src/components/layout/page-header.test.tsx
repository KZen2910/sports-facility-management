// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { PAGE_SPACING, PageHeader } from "./page-header";

// Đợt 4, mục 4.5: PageHeader (một h1, mô tả, vùng nút, ref).

afterEach(cleanup);

describe("PageHeader", () => {
  it("đúng một h1 với tiêu đề, mô tả và nút", () => {
    render(
      <PageHeader
        title="Nhân viên"
        description="12 nhân viên"
        actions={<button type="button">Thêm nhân viên</button>}
        breadcrumbs={<nav aria-label="Breadcrumb">Cụm sân</nav>}
      />,
    );
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toBe("Nhân viên");
    expect(screen.getByText("12 nhân viên")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thêm nhân viên" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
  });

  it("cỡ chữ: sm dùng type-h1-sm, lg dùng type-h1", () => {
    const { rerender } = render(<PageHeader title="A" />);
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("type-h1-sm");
    rerender(<PageHeader title="A" size="lg" />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("type-h1");
    expect(h1.className).not.toContain("type-h1-sm");
  });

  it("nhận ref và có thể focus bằng mã (tabIndex -1)", () => {
    const ref = createRef<HTMLHeadingElement>();
    render(<PageHeader title="Lịch tổng" headingRef={ref} />);
    expect(ref.current?.tagName).toBe("H1");
    ref.current?.focus();
    expect(document.activeElement).toBe(ref.current);
  });

  it("không có mô tả / nút thì không render vùng thừa", () => {
    const { container } = render(<PageHeader title="Bảng giá" />);
    expect(container.querySelectorAll("div")).toHaveLength(2);
  });

  it("khoảng cách chung: pt-6 lg:pt-10, gap-6 lg:gap-8", () => {
    expect(PAGE_SPACING).toContain("pt-6");
    expect(PAGE_SPACING).toContain("lg:pt-10");
    expect(PAGE_SPACING).toContain("gap-6");
    expect(PAGE_SPACING).toContain("lg:gap-8");
  });
});

describe("noel-nang-cao PageHeader season (TC-556)", () => {
  it("season thêm data-season-slot=page-head + relative, không thêm chữ", () => {
    const { container, rerender } = render(<PageHeader title="Hồ sơ" />);
    expect(container.querySelector("[data-season-slot]")).toBeNull();
    const text = container.textContent;
    rerender(<PageHeader title="Hồ sơ" season />);
    const el = container.querySelector('[data-season-slot="page-head"]')!;
    expect(el.className).toContain("relative");
    expect(container.textContent).toBe(text);
  });
});

describe("PageHeader frame (tet-theme TC-1600)", () => {
  it("chỉ thêm data-season-frame, không đổi slot Noel", () => {
    const { container, rerender } = render(<PageHeader title="A" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.hasAttribute("data-season-frame")).toBe(false);
    rerender(<PageHeader title="A" frame="scan-head" season />);
    expect(root.getAttribute("data-season-frame")).toBe("scan-head");
    expect(root.getAttribute("data-season-slot")).toBe("page-head");
  });
});

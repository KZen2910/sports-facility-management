// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { breadcrumbJsonLd, breadcrumbParent } from "./breadcrumb-items";
import { Breadcrumbs } from "./breadcrumbs";

// Đợt 4, mục 4.2: Breadcrumbs (nav, ol, aria-current ở mục cuối, mục cha cho điện thoại, JSON-LD).

afterEach(cleanup);

const ITEMS = [
  { label: "Trang chủ", href: "/" },
  { label: "Tìm sân", href: "/venues" },
  { label: "Sân Bình Minh", href: "/venues/binh-minh" },
];

describe("Breadcrumbs", () => {
  it("nav có nhãn, danh sách có thứ tự, mục cuối aria-current và không phải link", () => {
    render(<Breadcrumbs items={ITEMS} />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    const list = within(nav).getByRole("list");
    expect(list.tagName).toBe("OL");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);

    const last = within(items[2]).getByText("Sân Bình Minh");
    expect(last.getAttribute("aria-current")).toBe("page");
    expect(within(items[2]).queryByRole("link")).toBeNull();

    expect(within(items[0]).getByRole("link", { name: "Trang chủ" }).getAttribute("href")).toBe(
      "/",
    );
    expect(within(items[1]).getByRole("link", { name: "Tìm sân" }).getAttribute("href")).toBe(
      "/venues",
    );
  });

  it("điện thoại: có link tới mục cha gần nhất, ẩn từ 640px", () => {
    render(<Breadcrumbs items={ITEMS} />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    const back = within(nav)
      .getAllByRole("link")
      .find((link) => link.className.includes("sm:hidden"));
    expect(back?.getAttribute("href")).toBe("/venues");
    expect(back?.textContent).toBe("Tìm sân");
  });

  it("chỉ có một cấp: không có link mục cha", () => {
    render(<Breadcrumbs items={[{ label: "Tài khoản" }]} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("Tài khoản").getAttribute("aria-current")).toBe("page");
  });
});

describe("breadcrumbParent", () => {
  it("bỏ qua mục không có href", () => {
    expect(breadcrumbParent([{ label: "A", href: "/a" }, { label: "B" }, { label: "C" }])).toEqual({
      label: "A",
      href: "/a",
    });
    expect(breadcrumbParent([{ label: "C" }])).toBeNull();
  });
});

describe("breadcrumbJsonLd", () => {
  it("BreadcrumbList với url tuyệt đối, vị trí từ 1", () => {
    expect(breadcrumbJsonLd(ITEMS, "https://example.com")).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Trang chủ", item: "https://example.com/" },
        { "@type": "ListItem", position: 2, name: "Tìm sân", item: "https://example.com/venues" },
        {
          "@type": "ListItem",
          position: 3,
          name: "Sân Bình Minh",
          item: "https://example.com/venues/binh-minh",
        },
      ],
    });
  });

  it("mục cuối không có href vẫn được giữ (không có item)", () => {
    const ld = breadcrumbJsonLd(
      [{ label: "Trang chủ", href: "/" }, { label: "X" }],
      "https://a.vn",
    );
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Trang chủ", item: "https://a.vn/" },
      { "@type": "ListItem", position: 2, name: "X" },
    ]);
  });
});

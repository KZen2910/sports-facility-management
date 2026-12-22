// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// TC-494 (noel-nang-cao AC-01.5, BR-05): cảnh Hero mùa Noel chỉ là phần tử rỗng aria-hidden; chữ, thứ tự
// và số h1 của Hero không đổi.

vi.mock("@/features/browse/server", () => ({ getSports: async () => [] }));
vi.mock("@/features/browse/components/featured-venues", () => ({
  FeaturedVenues: () => <div data-testid="featured" />,
}));
vi.mock("@/features/browse/components/search-form", () => ({
  SearchForm: () => <form data-testid="search" />,
}));

import HomePage from "./page";

async function render(): Promise<Document> {
  const html = renderToStaticMarkup(await HomePage());
  return new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
}

describe("Hero trang chủ (noel-nang-cao)", () => {
  it("TC-494 cảnh lớn + cảnh rút gọn là phần tử RỖNG aria-hidden, đủ hai nhóm Sáng / Tối", async () => {
    const doc = await render();
    for (const name of ["hero-scene", "hero-scene-sm"]) {
      const scene = doc.querySelector(`[data-season-deco="${name}"]`) as HTMLElement;
      expect(scene, name).not.toBeNull();
      expect(scene.getAttribute("aria-hidden"), name).toBe("true");
      expect(scene.getAttribute("data-season-part"), name).toBe("noel");
      expect(scene.textContent, name).toBe("");
      for (const part of [
        "hero-day",
        "hero-night",
        "hero-sun",
        "hero-moon",
        "hero-tree-day",
        "hero-tree-night",
        "hero-lights",
      ])
        expect(
          scene.querySelector(`[data-season-deco="${part}"]`),
          `${name} ${part}`,
        ).not.toBeNull();
    }
    // Mọi phần tử trang trí đều rỗng, không có thuộc tính đọc được
    for (const el of doc.querySelectorAll("[data-season-deco]")) {
      expect(el.textContent).toBe("");
      expect(el.hasAttribute("alt")).toBe(false);
      expect(el.hasAttribute("role")).toBe(false);
    }
  });

  it("TC-494 đúng một h1; chữ Hero giữ nguyên; cảnh lớn đứng TRƯỚC vạch sân; dải hero-strip có lg:hidden", async () => {
    const doc = await render();
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelector("h1")?.textContent).toBe("Tối nay chơi ở đâu?");
    expect(doc.querySelector('[data-season-part="noel"]')?.textContent).toBe("Mùa Giáng Sinh");
    const hero = doc.querySelector('[data-season-slot="hero"]') as HTMLElement;
    const scene = hero.querySelector('[data-season-deco="hero-scene"]') as HTMLElement;
    const firstLines = hero.querySelector("svg") as SVGElement;
    expect(
      scene.compareDocumentPosition(firstLines) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const strip = hero.querySelector('[data-season-slot="hero-strip"]') as HTMLElement;
    expect(strip.className).toContain("lg:hidden");
    expect(strip.className).toContain("h-16");
    expect(strip.querySelector('[data-season-deco="hero-scene-sm"]')).not.toBeNull();
    // Thứ tự nội dung đọc được: h1, mô tả, form tìm
    const text = hero.textContent ?? "";
    expect(text.indexOf("Tối nay chơi ở đâu?")).toBeLessThan(text.indexOf("Xem giờ trống"));
    expect(hero.querySelector('[data-testid="search"]')).not.toBeNull();
  });
});

describe("Hero trang chủ chủ đề Tết (tet-theme PR2)", () => {
  it("TC-1567 pill 'Mừng Xuân' aria-hidden nằm sát h1; 'Đinh Mùi' là phần con tách riêng (CSS chỉ hiện khi có con giáp)", async () => {
    const doc = await render();
    const pill = doc.querySelector('[data-season-part="tet"]') as HTMLElement;
    expect(pill).not.toBeNull();
    expect(pill.getAttribute("aria-hidden")).toBe("true");
    expect(pill.textContent).toBe("Mừng Xuân Đinh Mùi");
    const year = pill.querySelector('[data-season-part="tet-dinh-mui"]') as HTMLElement;
    expect(year.textContent?.trim()).toBe("Đinh Mùi");
    // Bỏ phần con (khi không có con giáp) vẫn còn "Mừng Xuân" nguyên vẹn
    expect(pill.firstChild?.textContent).toBe("Mừng Xuân");
    // pill đặt tuyệt đối trên h1: không đẩy chữ
    expect(pill.className).toContain("absolute");
    expect(pill.className).toContain("bottom-full");
    // màu cố định #1A1210 trên #F5C518
    expect(pill.className.toLowerCase()).toContain("bg-[#f5c518]");
    expect(pill.className.toLowerCase()).toContain("text-[#1a1210]");
  });

  it("TC-1564 cảnh Hero Tết là div rỗng của SeasonInline, nằm trong Hero; h1 và mô tả không đổi", async () => {
    const doc = await render();
    const hero = doc.querySelector('[data-season-slot="hero"]') as HTMLElement;
    const inline = hero.querySelector("[data-season-inline='hero']") as HTMLElement;
    expect(inline).not.toBeNull();
    expect(inline.getAttribute("aria-hidden")).toBe("true");
    expect(inline.childElementCount).toBe(0);
  });
});

// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { VenuePhotos } from "./venue-photos";

// TC-513 (noel-nang-cao AC-02.4): ảnh bìa (cả nhánh minh hoạ) nằm trong lớp bọc venue-hero-hat để mũ
// Santa lớn tràn ra ngoài khung ảnh (đang overflow-hidden) mà không đổi bố cục.

afterEach(cleanup);

describe("VenuePhotos lớp bọc mũ Noel", () => {
  it("ảnh bìa thật: bọc relative data-season-slot=venue-hero-hat, khung ảnh bên trong giữ nguyên", () => {
    const { container } = render(
      <VenuePhotos
        coverImage="pickleball-2"
        gallery={["pickleball-1", "pickleball-3"]}
        sportName="Pickleball"
      />,
    );
    const hats = container.querySelectorAll('[data-season-slot="venue-hero-hat"]');
    expect(hats).toHaveLength(1);
    const hat = hats[0] as HTMLElement;
    expect(hat.className).toBe("relative");
    expect(hat.children).toHaveLength(1);
    const cover = hat.firstElementChild as HTMLElement;
    expect(cover.getAttribute("data-season-slot")).toBe("venue-hero-cover");
    expect(cover.getAttribute("data-cover")).toBe("photo");
    expect(cover.className).toContain("overflow-hidden");
    // Bộ ảnh nhỏ bên dưới KHÔNG bị bọc
    const gallery = container.querySelector('ul[aria-label="Bộ ảnh cụm sân"]') as HTMLElement;
    expect(gallery.closest('[data-season-slot="venue-hero-hat"]')).toBeNull();
  });

  it("không có ảnh bìa: minh hoạ theo môn cũng nằm trong lớp bọc", () => {
    const { container } = render(
      <VenuePhotos coverImage={null} gallery={[]} sportName="Pickleball" />,
    );
    const hat = container.querySelector('[data-season-slot="venue-hero-hat"]') as HTMLElement;
    expect(hat.className).toBe("relative");
    const cover = hat.firstElementChild as HTMLElement;
    expect(cover.getAttribute("data-cover")).toBe("illustration");
    expect(container.querySelector('ul[aria-label="Bộ ảnh cụm sân"]')).toBeNull();
  });
});

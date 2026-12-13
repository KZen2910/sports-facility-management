// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UploadedVenueImage } from "@/lib/venue-images";
import { VenuePhotos } from "./venue-photos";

// TC-513 (noel-nang-cao AC-02.4): ảnh bìa (cả nhánh minh hoạ) nằm trong lớp bọc venue-hero-hat để mũ
// Santa lớn tràn ra ngoài khung ảnh (đang overflow-hidden) mà không đổi bố cục.

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo-cloud"));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const up = (id: number, alt: string | null, host = "res.cloudinary.com"): UploadedVenueImage => ({
  mediaId: id,
  url: `https://${host}/demo-cloud/image/upload/c_fill,ar_16:10,w_1600/sfm/venue-photo/${id}.webp`,
  width: 1600,
  height: 1000,
  alt,
});

describe("VenuePhotos lớp bọc mũ Noel", () => {
  it("ảnh bìa thật: bọc relative data-season-slot=venue-hero-hat, khung ảnh bên trong giữ nguyên", () => {
    const { container } = render(
      <VenuePhotos
        coverImage="pickleball-2"
        gallery={["pickleball-1", "pickleball-3"]}
        venueName="Sân A"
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
      <VenuePhotos coverImage={null} gallery={[]} venueName="Sân A" sportName="Pickleball" />,
    );
    const hat = container.querySelector('[data-season-slot="venue-hero-hat"]') as HTMLElement;
    expect(hat.className).toBe("relative");
    const cover = hat.firstElementChild as HTMLElement;
    expect(cover.getAttribute("data-cover")).toBe("illustration");
    expect(container.querySelector('ul[aria-label="Bộ ảnh cụm sân"]')).toBeNull();
  });
});

// TC-770, TC-801
describe("VenuePhotos hai nguồn ảnh", () => {
  it("bìa tải lên + bộ ảnh [tải lên, mẫu, URL lạ, tải lên]: đúng thứ tự, bỏ URL lạ, mọi ảnh có alt", () => {
    const { container } = render(
      <VenuePhotos
        coverImage={up(1, "Cổng chính")}
        gallery={[up(2, null), "football-2", up(3, null, "evil.example"), up(4, "Khán đài")]}
        venueName="Sân A"
        sportName="Bóng đá mini"
      />,
    );
    const imgs = [...container.querySelectorAll("img")];
    // 1 bìa + 3 ảnh trong lưới (URL lạ bị bỏ, không ô trống)
    expect(imgs).toHaveLength(4);
    const list = container.querySelector('ul[aria-label="Bộ ảnh cụm sân"]') as HTMLElement;
    expect(list.querySelectorAll("li")).toHaveLength(3);
    expect(imgs.map((i) => i.getAttribute("alt"))).toEqual([
      "Cổng chính",
      "Ảnh cụm sân Sân A – 1",
      expect.stringMatching(/football|bóng/i),
      "Khán đài",
    ]);
    for (const img of imgs) expect(img.getAttribute("alt")).not.toBe("");
    // Ảnh bìa vẫn ưu tiên (LCP)
    expect(imgs[0].getAttribute("fetchpriority")).toBe("high");
    expect(imgs[0].getAttribute("src")).toContain(encodeURIComponent("res.cloudinary.com"));
  });

  it("bìa URL lạ → minh hoạ theo môn, không thẻ ảnh hỏng", () => {
    const { container } = render(
      <VenuePhotos
        coverImage={up(1, null, "evil.example")}
        gallery={[]}
        venueName="Sân A"
        sportName="Pickleball"
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[data-cover="illustration"]')).not.toBeNull();
  });

  it("alt chứa HTML hiển thị như văn bản (không tạo phần tử)", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const { container } = render(
      <VenuePhotos coverImage={up(1, evil)} gallery={[]} venueName="Sân A" sportName="x" />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe(evil);
  });
});

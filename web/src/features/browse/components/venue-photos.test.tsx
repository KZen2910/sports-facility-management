// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VENUE_PRIORITY_IMAGE_QUALITY, type UploadedVenueImage } from "@/lib/venue-images";
import { COVER_SIZES, VenuePhotos } from "./venue-photos";
import { renderToString } from "react-dom/server";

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
        slug="san-a"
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
      <VenuePhotos
        coverImage={null}
        gallery={[]}
        venueName="Sân A"
        slug="san-a"
        sportName="Pickleball"
      />,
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
        slug="san-a"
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
        slug="san-a"
        sportName="Pickleball"
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('[data-cover="illustration"]')).not.toBeNull();
  });

  it("alt chứa HTML hiển thị như văn bản (không tạo phần tử)", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const { container } = render(
      <VenuePhotos
        coverImage={up(1, evil)}
        gallery={[]}
        venueName="Sân A"
        slug="san-a"
        sportName="x"
      />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe(evil);
  });
});

// venue-lightbox FE-4 (TC-1394, TC-1398..1406): nút ảnh bọc từng ảnh thật; VenuePhotos vẫn là Server Component.
describe("VenuePhotos nút xem ảnh lớn", () => {
  const props = { venueName: "Sân A", slug: "san-a", sportName: "Pickleball" };

  it("TC-1394: bìa + 3 ảnh nhỏ → 4 nút, aria-label đúng alt, bìa đứng đầu", () => {
    const { container } = render(
      <VenuePhotos
        coverImage="pickleball-2"
        gallery={["pickleball-1", "pickleball-3", "pickleball-4"]}
        {...props}
      />,
    );
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons).toHaveLength(4);
    const imgs = [...container.querySelectorAll("img")];
    buttons.forEach((button, i) => {
      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("aria-label")).toBe(`Xem ảnh lớn: ${imgs[i].getAttribute("alt")}`);
    });
    expect(buttons[0].closest("[data-cover]")).not.toBeNull();
  });

  it("TC-1398: minh hoạ, không bộ ảnh → không nút; DOM như cũ", () => {
    const { container } = render(<VenuePhotos coverImage={null} gallery={[]} {...props} />);
    expect(container.querySelectorAll("button")).toHaveLength(0);
    expect(container.querySelector('[data-cover="illustration"] button')).toBeNull();
  });

  it("TC-1399: minh hoạ + 2 ảnh nhỏ → 2 nút (không tính bìa)", () => {
    const { container } = render(
      <VenuePhotos coverImage={null} gallery={["pickleball-1", "pickleball-3"]} {...props} />,
    );
    expect(container.querySelectorAll("button")).toHaveLength(2);
    expect(container.querySelector('[data-cover="illustration"] button')).toBeNull();
  });

  it("TC-1400: không ảnh nào → không nút, không dialog", () => {
    const { container } = render(<VenuePhotos coverImage={null} gallery={[]} {...props} />);
    expect(container.querySelectorAll("button, [role=dialog]")).toHaveLength(0);
  });

  it("TC-1402: ảnh trùng bìa và URL lạ bị bỏ, tối đa 5 nút (1 bìa + 4)", () => {
    const { container } = render(
      <VenuePhotos
        coverImage="pickleball-2"
        gallery={[
          "pickleball-2",
          up(3, null, "evil.example"),
          "pickleball-1",
          "pickleball-3",
          "pickleball-4",
          "football-1",
        ]}
        {...props}
      />,
    );
    expect(container.querySelectorAll("button")).toHaveLength(5);
    expect(container.querySelectorAll("img")).toHaveLength(5);
  });

  it("TC-1403: alt chứa HTML trong aria-label là văn bản thuần", () => {
    const evil = "<img src=x onerror=alert(1)><script>x</script>";
    const { container } = render(<VenuePhotos coverImage={up(1, evil)} gallery={[]} {...props} />);
    const button = container.querySelector("button") as HTMLElement;
    expect(button.getAttribute("aria-label")).toBe(`Xem ảnh lớn: ${evil}`);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(container.querySelector("script")).toBeNull();
  });

  it("TC-1404: HTML server có ảnh, alt, ul aria-label; không dialog / khung xem; số img = số ảnh", () => {
    const html = renderToString(
      <VenuePhotos
        coverImage="pickleball-2"
        gallery={["pickleball-1", "pickleball-3"]}
        {...props}
      />,
    );
    expect(html).toContain('aria-label="Bộ ảnh cụm sân"');
    expect(html).toContain('aria-label="Xem ảnh lớn:');
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("data-lightbox");
    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html).toMatch(/<img[^>]*alt="[^"]+"/);
  });

  it("TC-1405: bìa giữ fetchpriority high, sizes, hat chỉ có 1 con, đủ móc mùa", () => {
    const { container } = render(
      <VenuePhotos coverImage="pickleball-2" gallery={["pickleball-1"]} {...props} />,
    );
    const cover = container.querySelector("[data-cover=photo] img") as HTMLElement;
    expect(cover.getAttribute("fetchpriority")).toBe("high");
    expect(cover.getAttribute("sizes")).toBe(COVER_SIZES);
    expect(VENUE_PRIORITY_IMAGE_QUALITY).toBe(60); // venue-photos.tsx truyền đúng hằng này cho ảnh bìa
    const hat = container.querySelector('[data-season-slot="venue-hero-hat"]') as HTMLElement;
    expect(hat.children).toHaveLength(1);
    expect(container.querySelectorAll('[data-season-slot="venue-hero-cover"]')).toHaveLength(1);
    expect(container.querySelector('ul[aria-label="Bộ ảnh cụm sân"]')).not.toBeNull();
  });

  it("TC-1397: biểu tượng phóng to aria-hidden, không chặn bấm, góc dưới phải, ≥ 32px", () => {
    const { container } = render(<VenuePhotos coverImage="pickleball-2" gallery={[]} {...props} />);
    const icon = container.querySelector("[data-cover] button [aria-hidden]") as HTMLElement;
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.className).toContain("pointer-events-none");
    expect(icon.className).toMatch(/\bright-\d/);
    expect(icon.className).toMatch(/\bbottom-\d/);
    expect(icon.className).toContain("size-9");
  });

  it("TC-1406: nút ảnh bìa không có lớp z-* hay transform; vòng focus ::after z-[3]", () => {
    const { container } = render(<VenuePhotos coverImage="pickleball-2" gallery={[]} {...props} />);
    const button = container.querySelector("[data-cover] button") as HTMLElement;
    const base = button.className.split(/\s+/).filter((c) => !c.includes(":"));
    expect(base.filter((c) => /^-?z-|^transform|^translate|^scale|^rotate/.test(c))).toEqual([]);
    expect(button.className).toContain("after:z-[3]");
    expect(button.className).toContain("focus-visible:after:shadow-");
  });

  it("không có [role=dialog] trong lần render đầu", () => {
    const { container } = render(
      <VenuePhotos coverImage="pickleball-2" gallery={["pickleball-1"]} {...props} />,
    );
    expect(container.querySelector("[role=dialog]")).toBeNull();
  });
});

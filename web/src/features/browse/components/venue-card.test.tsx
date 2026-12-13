import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VENUE_PRIORITY_IMAGE_QUALITY, venueImageAlt } from "@/lib/venue-images";
import nextConfig from "../../../../next.config";
import type { PublicVenueCard } from "../types";
import { VENUE_CARD_SIZES, VenueCard } from "./venue-card";

// Thẻ cụm sân (ui-polish 1b): có ảnh bìa → next/image (fill, sizes theo lưới, lazy trừ thẻ ưu tiên);
// không có ảnh bìa / key lạ → minh hoạ SVG theo môn.

const venue: PublicVenueCard = {
  id: 1,
  slug: "san-bong-hoa-binh",
  name: "Sân bóng Hoà Bình",
  address: "12 Đường Mẫu, Quận 3",
  openTime: "06:00",
  closeTime: "23:00",
  sports: [{ id: 1, name: "Bóng đá mini" }],
  fromPrice: "300000",
  coverImage: "football-1",
  gallery: ["football-2"],
};

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo-cloud"));
afterEach(() => vi.unstubAllEnvs());

const uploaded = (host = "res.cloudinary.com") => ({
  mediaId: 5,
  url: `https://${host}/demo-cloud/image/upload/c_fill,ar_16:10,w_1600/sfm/venue-photo/x.webp`,
  width: 1600,
  height: 1000,
  alt: null,
});

const parse = (html: string) => {
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  return { imgs, html };
};
const attr = (tag: string, name: string) =>
  new RegExp(` ${name}="([^"]*)"`, "i").exec(tag)?.[1]?.replace(/&amp;/g, "&");

describe("VenueCard – ảnh bìa", () => {
  it("có ảnh bìa: một <img> alt mô tả ảnh, src ảnh thư viện, sizes lưới trang chủ, lazy, không có SVG minh hoạ", () => {
    const { imgs, html } = parse(renderToStaticMarkup(<VenueCard venue={venue} />));
    expect(imgs).toHaveLength(1);
    const img = imgs[0];
    expect(attr(img, "alt")).toBe(venueImageAlt("football-1"));
    expect(attr(img, "src")).toContain(encodeURIComponent("/venues/football-1.webp"));
    expect(attr(img, "sizes")).toBe(VENUE_CARD_SIZES.home);
    expect(attr(img, "loading")).toBe("lazy");
    expect(attr(img, "fetchpriority")).toBeUndefined();
    expect(attr(img, "src")).toContain("q=75");
    expect(html).toContain('data-cover="photo"');
    expect(html).not.toContain('role="img"');
  });

  it("lưới /venues: sizes theo lưới kết quả; thẻ ưu tiên tải ngay, fetchpriority high", () => {
    const { imgs } = parse(
      renderToStaticMarkup(<VenueCard venue={venue} layout="results" priority />),
    );
    expect(attr(imgs[0], "sizes")).toBe(VENUE_CARD_SIZES.results);
    expect(attr(imgs[0], "loading")).not.toBe("lazy");
    expect(attr(imgs[0], "fetchpriority")).toBe("high");
  });

  it("thẻ ưu tiên (LCP) nén mạnh hơn: quality nằm trong images.qualities của next.config", () => {
    const qualities = nextConfig.images?.qualities;
    expect(qualities).toContain(VENUE_PRIORITY_IMAGE_QUALITY);
    // Vitest không nạp next.config vào next/image: truyền cấu hình ảnh qua context như lúc chạy thật
    const { imgs } = parse(
      renderToStaticMarkup(
        <ImageConfigContext.Provider value={{ ...imageConfigDefault, qualities }}>
          <VenueCard venue={venue} priority />
          <VenueCard venue={venue} />
        </ImageConfigContext.Provider>,
      ),
    );
    expect(attr(imgs[0], "src")).toContain(`q=${VENUE_PRIORITY_IMAGE_QUALITY}`);
    expect(attr(imgs[1], "src")).toContain("q=75");
  });

  // TC-769
  it("bìa tải lên (URL hợp lệ): next/image với URL Cloudinary, khung 16:10, alt sinh theo tên cụm", () => {
    const { imgs, html } = parse(
      renderToStaticMarkup(<VenueCard venue={{ ...venue, coverImage: uploaded() }} />),
    );
    expect(imgs).toHaveLength(1);
    expect(attr(imgs[0], "src")).toContain(encodeURIComponent("res.cloudinary.com/demo-cloud"));
    expect(attr(imgs[0], "alt")).toBe("Ảnh cụm sân Sân bóng Hoà Bình");
    expect(html).toContain("aspect-[16/10]");
    expect(html).toContain('data-cover="photo"');
    expect(html).toContain('data-season-slot="venue-cover"');
  });

  it("bìa tải lên URL lạ hoặc chưa cấu hình cloud → minh hoạ theo môn, không <img> hỏng", () => {
    const evil = renderToStaticMarkup(
      <VenueCard venue={{ ...venue, coverImage: uploaded("evil.example") }} />,
    );
    expect(parse(evil).imgs).toHaveLength(0);
    expect(evil).toContain('data-cover="illustration"');
    vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "");
    const unset = renderToStaticMarkup(<VenueCard venue={{ ...venue, coverImage: uploaded() }} />);
    expect(parse(unset).imgs).toHaveLength(0);
    expect(unset).toContain('data-cover="illustration"');
  });

  it.each([null, "football-9"])("ảnh bìa %s → minh hoạ SVG theo môn, không có <img>", (cover) => {
    const { imgs, html } = parse(
      renderToStaticMarkup(<VenueCard venue={{ ...venue, coverImage: cover }} />),
    );
    expect(imgs).toHaveLength(0);
    expect(html).toContain('data-cover="illustration"');
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Minh hoạ sân Bóng đá mini"/);
  });

  it("khung ảnh luôn 16:10, link duy nhất trỏ tới trang chi tiết (giữ ?date=)", () => {
    const html = renderToStaticMarkup(<VenueCard venue={venue} date="2026-11-30" />);
    expect(html).toContain("aspect-[16/10]");
    const links = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);
    expect(links).toEqual(["/venues/san-bong-hoa-binh?date=2026-11-30"]);
  });
});

describe("VenueCard – số sân trống tối nay (đợt 3)", () => {
  const text = (v: PublicVenueCard) => renderToStaticMarkup(<VenueCard venue={v} />);

  it('n > 0: hiện "Còn n sân trống tối nay"', () => {
    expect(text({ ...venue, freeCourtsTonight: 3 })).toContain("Còn 3 sân trống tối nay");
  });
  it('0: hiện "Tối nay đã kín sân", không có chữ "Còn"', () => {
    const html = text({ ...venue, freeCourtsTonight: 0 });
    expect(html).toContain("Tối nay đã kín sân");
    expect(html).not.toContain("sân trống tối nay");
  });
  it("null hoặc thiếu trường: không hiện dòng nào", () => {
    for (const v of [{ ...venue, freeCourtsTonight: null }, venue]) {
      const html = text(v);
      expect(html).not.toContain("tối nay");
      expect(html).not.toContain("Tối nay");
    }
  });
});

describe("VenueCard – móc chủ đề theo mùa (TC-457)", () => {
  it("lớp bọc data-season-slot=venue-card ngoài article; khung ảnh venue-cover; một link; không ribbon", () => {
    const html = renderToStaticMarkup(<VenueCard venue={venue} />);
    expect(html.startsWith('<div data-season-slot="venue-card"')).toBe(true);
    expect(html.indexOf('data-season-slot="venue-card"')).toBeLessThan(html.indexOf("<article"));
    expect(html).toContain('data-season-slot="venue-cover"');
    expect([...html.matchAll(/<a\b/g)]).toHaveLength(1);
    expect(html).not.toMatch(/ribbon|Giáng Sinh|Noel/i);
    const illustration = renderToStaticMarkup(<VenueCard venue={{ ...venue, coverImage: null }} />);
    expect(illustration).toContain('data-season-slot="venue-cover"');
  });
});

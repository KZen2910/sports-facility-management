import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { venueImageAlt } from "@/lib/venue-images";
import type { PublicVenue } from "../types";
import { VenueInfo } from "./venue-info";
import { COVER_SIZES, GALLERY_SIZES } from "./venue-photos";

// Trang chi tiết cụm sân (ui-polish 1b): ảnh bìa lớn tải ngay (LCP) + bộ ảnh lazy; không có ảnh thì
// minh hoạ SVG cùng khung, không render lưới bộ ảnh rỗng.

const venue: PublicVenue = {
  id: 2,
  slug: "clb-pickleball-sao-mai",
  name: "CLB Pickleball Sao Mai",
  address: "Số 2 Đường Mẫu, Quận 1",
  description: null,
  openTime: "06:00",
  closeTime: "22:00",
  updatedAt: "2026-11-27T00:00:00.000Z",
  fromPrice: "120000",
  sports: [{ id: 2, name: "Pickleball" }],
  courts: [],
  coverImage: "pickleball-2",
  gallery: ["pickleball-1", "pickleball-3", "pickleball-4"],
};

const imgs = (html: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
const attr = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`, "i").exec(tag)?.[1];

describe("VenueInfo – ảnh", () => {
  it("có ảnh bìa + 3 ảnh: ảnh bìa đầu tiên tải ngay, bộ ảnh là danh sách 3 ảnh lazy", () => {
    const html = renderToStaticMarkup(<VenueInfo venue={venue} />);
    const all = imgs(html);
    expect(all).toHaveLength(4);
    const [cover, ...gallery] = all;
    expect(attr(cover, "alt")).toBe(venueImageAlt("pickleball-2"));
    expect(attr(cover, "fetchpriority")).toBe("high");
    expect(attr(cover, "loading")).not.toBe("lazy");
    expect(attr(cover, "sizes")).toBe(COVER_SIZES);
    expect(gallery.map((img) => attr(img, "alt"))).toEqual(
      ["pickleball-1", "pickleball-3", "pickleball-4"].map(venueImageAlt),
    );
    for (const img of gallery) {
      expect(attr(img, "loading")).toBe("lazy");
      expect(attr(img, "sizes")).toBe(GALLERY_SIZES);
    }
    expect(html).toMatch(/<ul aria-label="Bộ ảnh cụm sân"[^>]*>(<li\b.*?<\/li>){3}<\/ul>/);
    expect((html.match(/<h1\b/g) ?? []).length).toBe(1);
  });

  it("không ảnh bìa, bộ ảnh rỗng: minh hoạ SVG theo môn, không có <img>, không có danh sách ảnh", () => {
    const html = renderToStaticMarkup(
      <VenueInfo venue={{ ...venue, coverImage: null, gallery: [] }} />,
    );
    expect(imgs(html)).toHaveLength(0);
    expect(html).toContain('data-cover="illustration"');
    expect(html).toMatch(/aria-label="Minh hoạ sân Pickleball"/);
    expect(html).not.toContain("Bộ ảnh cụm sân");
  });

  it("không ảnh bìa nhưng có bộ ảnh: minh hoạ + bộ ảnh; key lạ trong bộ ảnh bị bỏ", () => {
    const html = renderToStaticMarkup(
      <VenueInfo venue={{ ...venue, coverImage: null, gallery: ["badminton-1", "khong-co"] }} />,
    );
    expect(html).toContain('data-cover="illustration"');
    const all = imgs(html);
    expect(all).toHaveLength(1);
    expect(attr(all[0], "alt")).toBe(venueImageAlt("badminton-1"));
  });
});

// ui-polish-2 FE-5 (AC-03.1): link nhảy tới bảng giá, thẻ a thường, ẩn từ 1024px
describe("VenueInfo – link Xem bảng giá", () => {
  const court = {
    id: 5,
    name: "Sân 1",
    sport: { id: 2, name: "Pickleball" },
    fromPrice: "120000",
    priceTable: [],
  };
  it("có sân: thẻ a #bang-gia, ≥ 44px, lg:hidden", () => {
    const html = renderToStaticMarkup(<VenueInfo venue={{ ...venue, courts: [court] }} />);
    const tag = /<a\b[^>]*href="#bang-gia"[^>]*>Xem bảng giá<\/a>/.exec(html)?.[0] ?? "";
    expect(tag).toContain("min-h-11");
    expect(tag).toContain("lg:hidden");
  });
  it("không có sân: không có link (không trỏ tới mốc không tồn tại)", () => {
    const html = renderToStaticMarkup(<VenueInfo venue={venue} />);
    expect(html).not.toContain("#bang-gia");
  });
});

import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VENUE_PRIORITY_IMAGE_QUALITY, venueImageAlt } from "@/lib/venue-images";
import nextConfig from "../../../../next.config";
import type { PublicVenueCard } from "../types";
import { VENUE_CARD_SIZES, VenueCard, VenueCardSkeleton } from "./venue-card";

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

// ui-polish-2 FE-7 (US-02, BR-05)
describe("VenueCard – bố cục mới (ui-polish-2)", () => {
  const html = (v: PublicVenueCard = venue) => renderToStaticMarkup(<VenueCard venue={v} />);

  it("một link duy nhất, tên đọc = tên cụm sân; 'Xem sân' là chữ trang trí aria-hidden", () => {
    const out = html();
    const links = [...out.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)];
    expect(links).toHaveLength(1);
    expect(links[0][1]).toBe("Sân bóng Hoà Bình");
    expect(out).toMatch(/<span aria-hidden="true"[^>]*>Xem sân</);
  });

  it("nhãn tối nay nằm TRONG khung ảnh, góc dưới trái; 3 nhánh", () => {
    const many = html({ ...venue, freeCourtsTonight: 3 });
    const cover = many.slice(many.indexOf('data-season-slot="venue-cover"'));
    expect(cover.indexOf("Còn 3 sân trống tối nay")).toBeGreaterThan(0);
    expect(cover.indexOf("Còn 3 sân trống tối nay")).toBeLessThan(cover.indexOf("</div>"));
    expect(many).toContain("bottom-2 left-2");
    expect(html({ ...venue, freeCourtsTonight: 0 })).toContain("Tối nay đã kín sân");
    expect(html({ ...venue, freeCourtsTonight: null })).not.toMatch(/tối nay/i);
  });

  it("nhãn tối nay cũng có khi ảnh là minh hoạ SVG", () => {
    const out = html({ ...venue, coverImage: null, freeCourtsTonight: 2 });
    expect(out).toContain("Còn 2 sân trống tối nay");
  });

  it("giá tách số và đơn vị; không có giá → 'Chưa có giá'", () => {
    const out = html();
    expect(out).toMatch(/>Từ<\/span>/);
    expect(out).toMatch(/text-2xl[^>]*>300\.000[^<]*₫<\/span>/);
    expect(out).toContain(">/giờ<");
    const none = html({ ...venue, fromPrice: null });
    expect(none).toContain("Chưa có giá");
    expect(none).not.toContain("/giờ");
  });

  it("giữ móc Noel / tour, bo góc 2xl, hiệu ứng nhấc 4px + ảnh 1,05, tên cắt 2 dòng", () => {
    const out = html();
    expect(out).toContain('data-tour="venue-card"');
    expect(out).toContain("rounded-2xl");
    expect(out).toContain("motion-safe:hover:-translate-y-1");
    expect(out).toContain("motion-safe:group-hover:scale-105");
    expect(out).toContain("duration-300");
    expect(out).toContain("line-clamp-2");
    expect(out).toContain('data-reveal=""');
    expect(renderToStaticMarkup(<VenueCard venue={venue} priority />)).not.toContain("data-reveal");
  });
});

// TC-1317 (QA ui-polish-2): giá sai dạng không được hiện "NaN" / "0 ₫"
describe("VenueCard – giá sai dạng (TC-1317)", () => {
  const html = (fromPrice: string | null) =>
    renderToStaticMarkup(<VenueCard venue={{ ...venue, fromPrice }} />);

  it.each(["abc", "", "12,5"])("fromPrice %j: không hiện NaN, Infinity hay '0 ₫'", (price) => {
    const out = html(price);
    expect(out).not.toMatch(/NaN|Infinity/);
    expect(out).not.toContain("0 ₫");
  });

  // Bug B-1: code chỉ xử lý `fromPrice === null`; chuỗi sai dạng đi vào formatVnd → "—" kèm "Từ" và "/giờ".
  // `it.fails`: xanh khi còn lỗi; khi developer sửa, test này đỏ để nhắc đổi thành `it.each`.
  it.fails.each(["abc", "", "12,5"])("fromPrice %j: hiện 'Chưa có giá' (B-1)", (price) => {
    const out = html(price);
    expect(out).toContain("Chưa có giá");
    expect(out).not.toContain("/giờ");
  });
});

describe("VenueCardSkeleton (AC-02.4)", () => {
  it("cùng khung với thẻ: ảnh 16:10, tên h-7, hàng cuối border-t pt-3 có h-8, aria-hidden", () => {
    const out = renderToStaticMarkup(<VenueCardSkeleton />);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain("aspect-[16/10]");
    expect(out).toContain("rounded-2xl");
    expect(out).toContain("h-7");
    expect(out).toMatch(/border-t pt-3/);
    expect(out).toContain("h-8");
  });

  // TC-1319 / TC-1325: jsdom không có bố cục nên so lớp chiều cao của khối giả với phần thật.
  it("mỗi khối giả cao bằng phần thật: tên h-7 = leading-7, chip h-5 = Badge, giá h-8 = leading-8, dòng phụ h-5", () => {
    const real = renderToStaticMarkup(<VenueCard venue={venue} />);
    const skeleton = renderToStaticMarkup(<VenueCardSkeleton />);
    const count = (html: string, token: RegExp) => html.match(token)?.length ?? 0;
    // Thẻ thật: tên leading-7 (28px), giá leading-8 (32px), chip Badge h-5 (20px), 2 dòng phụ text-sm
    expect(real).toContain("leading-7");
    expect(real).toContain("leading-8");
    expect(real).toMatch(/<span[^>]*\bh-5\b[^>]*data-slot="badge"|data-slot="badge"[^>]*\bh-5\b/);
    // Khung giả: h-7 (tên), 3 khối h-5 (địa chỉ, giờ, chip), h-8 (giá), h-5 (Xem sân)
    expect(count(skeleton, /\bh-7\b/g)).toBe(1);
    expect(count(skeleton, /\bh-5\b/g)).toBe(4);
    expect(count(skeleton, /\bh-8\b/g)).toBe(1);
    // Cùng padding, khoảng cách và đường kẻ của thẻ thật (tên 1 dòng thì chênh ≤ 4px)
    for (const token of ["p-4", "gap-2", "gap-1", "border-t pt-3", "mt-auto", "aspect-[16/10]"]) {
      expect(real, token).toContain(token);
      expect(skeleton, token).toContain(token);
    }
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DESCRIPTION_MAX,
  serializeJsonLd,
  venueDescription,
  venueJsonLd,
  venueTitle,
  venuesCanonical,
} from "./seo";

// TC-113, TC-114, TC-132 (phần hàm thuần)

const NBSP = " ";
const base = {
  slug: "nha-thi-dau-binh-minh",
  name: "Nhà thi đấu Bình Minh",
  address: "12 Đường Mẫu, Quận 3",
  description: "Dòng 1\nDòng 2" as string | null,
  openTime: "06:00",
  closeTime: "23:00",
  fromPrice: "120000" as string | null,
  coverImage: null as string | null,
};
const len = (s: string) => Array.from(s).length;

describe("TC-113 venueTitle", () => {
  it("có giá / không giá", () => {
    expect(venueTitle(base)).toBe(
      `Nhà thi đấu Bình Minh – Đặt sân online, giá từ 120.000${NBSP}₫/giờ`,
    );
    expect(venueTitle({ ...base, fromPrice: null })).toBe("Nhà thi đấu Bình Minh – Đặt sân online");
  });
});

describe("TC-113 venueDescription", () => {
  it("gộp khoảng trắng và xuống dòng", () => {
    expect(venueDescription({ ...base, description: "  Sân   đẹp\n\n có  đèn \t" })).toBe(
      "Sân đẹp có đèn",
    );
  });

  it("159 và 160 ký tự có dấu: giữ nguyên, không thêm …", () => {
    for (const n of [159, 160]) {
      const text = "ệ".repeat(n);
      expect(venueDescription({ ...base, description: text })).toBe(text);
    }
  });

  it("161 / 400 ký tự: ≤ 160 kể cả …, cắt ở ranh giới từ", () => {
    for (const total of [161, 400]) {
      const words = Array.from({ length: 100 }, (_, i) => `từ${i}`)
        .join(" ")
        .slice(0, total);
      const result = venueDescription({ ...base, description: words });
      expect(len(result)).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(result.endsWith("…")).toBe(true);
      const body = result.slice(0, -1);
      expect(words.startsWith(body)).toBe(true);
      // cắt đúng chỗ dấu cách: phần tiếp theo trong văn bản gốc là dấu cách
      expect(words[body.length]).toBe(" ");
    }
  });

  it("đếm theo ký tự NFC, không theo NFD", () => {
    const nfd = "ệ ".repeat(80).normalize("NFD");
    const result = venueDescription({ ...base, description: nfd });
    expect(len(result)).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(result.normalize("NFC")).toBe(result);
  });

  it("bỏ dấu câu thừa trước …", () => {
    const text = `${"a".repeat(150)}, ${"b".repeat(20)}`;
    expect(venueDescription({ ...base, description: text })).toBe(`${"a".repeat(150)}…`);
  });

  it("1 từ dài 300 ký tự → cắt cứng 159 + …", () => {
    const result = venueDescription({ ...base, description: "x".repeat(300) });
    expect(result).toBe(`${"x".repeat(159)}…`);
    expect(len(result)).toBe(160);
  });

  it("rỗng / null → câu dựng từ tên, địa chỉ, giờ mở cửa (giữ 24:00)", () => {
    const expected = "Nhà thi đấu Bình Minh tại 12 Đường Mẫu, Quận 3, mở cửa 06:00 – 24:00";
    expect(venueDescription({ ...base, description: null, closeTime: "24:00" })).toBe(expected);
    expect(venueDescription({ ...base, description: "  \n ", closeTime: "24:00" })).toBe(expected);
  });
});

describe("TC-114 venueJsonLd", () => {
  const site = "https://datsan.vn";

  it("đủ trường SportsActivityLocation", () => {
    const data = venueJsonLd(base, site);
    expect(data).toMatchObject({
      "@context": "https://schema.org",
      "@type": "SportsActivityLocation",
      name: base.name,
      url: "https://datsan.vn/venues/nha-thi-dau-binh-minh",
      address: { "@type": "PostalAddress", streetAddress: base.address, addressCountry: "VN" },
      priceRange: `Từ 120.000${NBSP}₫/giờ`,
    });
    const hours = data.openingHoursSpecification as Array<{ opens: string; closes: string }>;
    expect(hours).toHaveLength(7);
    expect(hours[0]).toMatchObject({ opens: "06:00", closes: "23:00" });
  });

  it("image: không ảnh bìa → ảnh Open Graph; có ảnh bìa → [ảnh bìa, ảnh Open Graph]", () => {
    const og = "https://datsan.vn/venues/nha-thi-dau-binh-minh/opengraph-image";
    expect(venueJsonLd(base, site).image).toBe(og);
    expect(venueJsonLd({ ...base, coverImage: "badminton-2" }, site).image).toEqual([
      "https://datsan.vn/venues/badminton-2.webp",
      og,
    ]);
    // key không còn trong thư viện → như không có ảnh bìa
    expect(venueJsonLd({ ...base, coverImage: "badminton-9" }, site).image).toBe(og);
  });

  // TC-771
  describe("ảnh bìa tải lên", () => {
    const og = "https://datsan.vn/venues/nha-thi-dau-binh-minh/opengraph-image";
    const cover = (host = "res.cloudinary.com") => ({
      mediaId: 9,
      url: `https://${host}/demo-cloud/image/upload/c_fill,ar_16:10,w_1600/sfm/x.webp`,
      width: 1600,
      height: 1000,
      alt: null,
    });
    beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "demo-cloud"));
    afterEach(() => vi.unstubAllEnvs());

    it("image[0] là URL tuyệt đối https của ảnh bìa, rồi tới ảnh Open Graph; JSON hợp lệ", () => {
      const data = venueJsonLd({ ...base, coverImage: cover() }, site);
      expect(data.image).toEqual([cover().url, og]);
      expect((data.image as string[])[0]).toMatch(/^https:\/\//);
      expect(() => JSON.parse(serializeJsonLd(data))).not.toThrow();
    });

    it("URL lạ → bỏ, chỉ còn ảnh Open Graph", () => {
      expect(venueJsonLd({ ...base, coverImage: cover("evil.example") }, site).image).toBe(og);
    });
  });

  it("24:00 → closes 23:59; không giá → không có priceRange", () => {
    const data = venueJsonLd({ ...base, closeTime: "24:00", fromPrice: null }, site);
    const hours = data.openingHoursSpecification as Array<{ closes: string }>;
    expect(hours.every((h) => h.closes === "23:59")).toBe(true);
    expect(data).not.toHaveProperty("priceRange");
  });

  it("serializeJsonLd: không còn < thô, JSON.parse ra đúng dữ liệu gốc", () => {
    const evil = {
      ...base,
      name: "<b>QA</b>",
      description: "</script><script>alert(1)</script>",
    };
    const data = venueJsonLd(evil, site);
    const text = serializeJsonLd(data);
    expect(text).not.toContain("<");
    expect(text).toContain("\\u003c/script>");
    expect(JSON.parse(text)).toEqual(data);
  });
});

describe("TC-132 venuesCanonical", () => {
  it.each([
    [{ page: 1 }, 1, "/venues"],
    [{ page: 2 }, 2, "/venues?page=2"],
    [{ page: 99 }, 3, "/venues?page=3"],
    [{ page: 2, sport: 1 }, 2, "/venues"],
    [{ page: 1, date: "2026-11-10" }, 1, "/venues"],
    [{ page: 5 }, 1, "/venues"], // total = 0 → API trả trang 1
  ])("%j (trang thực %d) → %s", (search, actual, expected) => {
    expect(venuesCanonical(search, actual)).toBe(expected);
  });
});

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { apiParityReady } from "@/test/api-parity";
import {
  MAX_GALLERY_IMAGES,
  VENUE_IMAGES,
  VENUE_IMAGE_KEYS,
  isVenueImageFile,
  isVenueImageKey,
  resolveVenueImage,
  venueImageIdentity,
  venueImage,
  venueImageAlt,
  venueImageSrc,
} from "./venue-images";

// Thư viện ảnh cụm sân (ui-polish design-api.md): 15 key, có file ảnh, alt khớp CREDITS.md, cùng
// danh sách với API (api/src/lib/venueImages.ts).

const publicFile = (name: string) =>
  fileURLToPath(new URL(`../../public/venues/${name}`, import.meta.url));

describe("thư viện ảnh cụm sân", () => {
  it("15 key không trùng, 5 ảnh mỗi môn", () => {
    expect(VENUE_IMAGE_KEYS).toHaveLength(15);
    expect(new Set(VENUE_IMAGE_KEYS).size).toBe(15);
    for (const sport of ["football", "pickleball", "badminton"]) {
      expect(VENUE_IMAGES.filter((image) => image.sport === sport)).toHaveLength(5);
    }
  });

  it("mỗi key có file public/venues/<key>.webp", () => {
    for (const key of VENUE_IMAGE_KEYS) expect(existsSync(publicFile(`${key}.webp`))).toBe(true);
  });

  it("alt trùng cột Mô tả trong CREDITS.md", () => {
    const credits = readFileSync(publicFile("CREDITS.md"), "utf8");
    for (const { key, alt } of VENUE_IMAGES) {
      expect(credits).toContain(`| \`${key}\` | ${alt} |`);
    }
  });

  it("venueImageSrc, venueImageAlt, venueImage", () => {
    expect(venueImageSrc("football-1")).toBe("/venues/football-1.webp");
    expect(venueImageAlt("badminton-2")).toMatch(/cầu lông/i);
    expect(venueImageAlt("khong-co")).toBe("Ảnh cụm sân");
    expect(venueImage("pickleball-3")?.sport).toBe("pickleball");
    expect(venueImage(null)).toBeUndefined();
    expect(venueImage("football-9")).toBeUndefined();
  });

  it("isVenueImageKey / isVenueImageFile chỉ nhận ảnh trong thư viện", () => {
    expect(isVenueImageKey("football-5")).toBe(true);
    expect(isVenueImageKey("football-6")).toBe(false);
    expect(isVenueImageKey(1)).toBe(false);
    expect(isVenueImageFile("football-5.webp")).toBe(true);
    expect(isVenueImageFile("football-5")).toBe(false);
    expect(isVenueImageFile("football-6.webp")).toBe(false);
    expect(isVenueImageFile("CREDITS.md")).toBe(false);
  });
});

// TC-766, TC-767: resolveVenueImage là chỗ duy nhất biết hai nguồn ảnh
describe("resolveVenueImage", () => {
  const CLOUD = "demo-cloud";
  const url = `https://res.cloudinary.com/${CLOUD}/image/upload/c_fill,ar_16:10/sfm/x.webp`;
  const upload = (alt: string | null, u = url) => ({
    mediaId: 7,
    url: u,
    width: 1600,
    height: 1000,
    alt,
  });

  it("ảnh mẫu → /venues/<key>.webp, alt có sẵn, source library", () => {
    expect(resolveVenueImage("football-1", { venueName: "Sân A" }, CLOUD)).toEqual({
      src: "/venues/football-1.webp",
      alt: venueImageAlt("football-1"),
      source: "library",
    });
  });

  it("ảnh tải lên có alt → dùng alt đã trim", () => {
    const r = resolveVenueImage(upload("  Cổng chính  "), { venueName: "Sân A" }, CLOUD);
    expect(r).toEqual({ src: url, alt: "Cổng chính", source: "upload" });
  });

  it("alt null: bìa → 'Ảnh cụm sân <tên>', bộ ảnh vị trí 2 → '... – 2'", () => {
    expect(resolveVenueImage(upload(null), { venueName: "Sân A" }, CLOUD)?.alt).toBe(
      "Ảnh cụm sân Sân A",
    );
    expect(resolveVenueImage(upload("  "), { venueName: "Sân A", index: 2 }, CLOUD)?.alt).toBe(
      "Ảnh cụm sân Sân A – 2",
    );
  });

  it.each([
    ["host khác", upload(null, `https://evil.example/${CLOUD}/image/upload/x.webp`)],
    ["http", upload(null, `http://res.cloudinary.com/${CLOUD}/image/upload/x.webp`)],
    ["cloud khác", upload(null, "https://res.cloudinary.com/other/image/upload/x.webp")],
    ["javascript:", upload(null, "javascript:alert(1)")],
    ["key lạ", "football-99"],
  ])("%s → null", (_name, ref) => {
    expect(resolveVenueImage(ref, { venueName: "Sân A" }, CLOUD)).toBeNull();
  });

  it("cloud chưa cấu hình → ảnh tải lên là null, ảnh mẫu vẫn dùng được", () => {
    expect(resolveVenueImage(upload(null), { venueName: "Sân A" }, null)).toBeNull();
    expect(resolveVenueImage("badminton-1", { venueName: "Sân A" }, null)?.source).toBe("library");
  });

  it("null / undefined → null; venueImageIdentity", () => {
    expect(resolveVenueImage(null, { venueName: "A" })).toBeNull();
    expect(resolveVenueImage(undefined, { venueName: "A" })).toBeNull();
    expect(venueImageIdentity("football-1")).toBe("football-1");
    expect(venueImageIdentity(upload(null))).toBe("m:7");
  });
});

const apiPath = fileURLToPath(new URL("../../../api/src/lib/venueImages.ts", import.meta.url));
const apiZodPath = fileURLToPath(new URL("../../../api/node_modules/zod", import.meta.url));

describe.skipIf(!apiParityReady([apiPath, apiZodPath]))("cùng thư viện với API", () => {
  it("cùng danh sách key và cùng giới hạn bộ ảnh", async () => {
    const api = (await import(/* @vite-ignore */ pathToFileURL(apiPath).href)) as {
      VENUE_IMAGE_KEYS: readonly string[];
      MAX_GALLERY_IMAGES: number;
    };
    expect([...VENUE_IMAGE_KEYS]).toEqual([...api.VENUE_IMAGE_KEYS]);
    expect(MAX_GALLERY_IMAGES).toBe(api.MAX_GALLERY_IMAGES);
  });
});

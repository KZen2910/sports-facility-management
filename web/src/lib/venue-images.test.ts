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

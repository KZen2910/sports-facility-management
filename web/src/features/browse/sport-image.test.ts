import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sportImage, sportImageKey } from "./sport-image";

// TC-116 (Q12, TL-5)

describe("sportImageKey", () => {
  it.each([
    ["Bóng đá mini", "bong-da"],
    ["bong da", "bong-da"],
    ["Pickleball", "pickleball"],
    ["PICKLEBALL", "pickleball"],
    ["Cầu lông", "cau-long"],
    ["Cầu lông".normalize("NFD"), "cau-long"],
    ["Tennis", "san-the-thao"],
    [undefined, "san-the-thao"],
  ])("%s → %s", (name, key) => {
    expect(sportImageKey(name)).toBe(key);
  });
});

describe("sportImage", () => {
  it("alt 'Minh hoạ sân <môn>', kích thước 16:9", () => {
    expect(sportImage("Pickleball")).toEqual({
      key: "pickleball",
      src: "/images/sports/pickleball.svg",
      alt: "Minh hoạ sân Pickleball",
      width: 640,
      height: 360,
    });
    expect(sportImage(undefined).alt).toBe("Minh hoạ sân thể thao");
  });

  it("mọi file ảnh tồn tại trong public/images/sports", () => {
    for (const key of ["bong-da", "pickleball", "cau-long", "san-the-thao"]) {
      const file = fileURLToPath(
        new URL(`../../../public/images/sports/${key}.svg`, import.meta.url),
      );
      expect(existsSync(file), key).toBe(true);
    }
  });
});

import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isAllowedMediaUrl, mediaRemotePatterns, parseCloudName } from "./media-config";

const CLOUD = "demo-cloud_1";

describe("parseCloudName", () => {
  it.each([
    ["demo-cloud_1", "demo-cloud_1"],
    ["  abc  ", "abc"],
    ["a".repeat(64), "a".repeat(64)],
  ])("%j hợp lệ", (input, expected) => expect(parseCloudName(input)).toBe(expected));

  it.each([undefined, "", "   ", "a/b", "has space", "UPPER", "a".repeat(65), "x.y", "ê"])(
    "%j không hợp lệ → null",
    (input) => expect(parseCloudName(input)).toBeNull(),
  );
});

// TC-768
describe("mediaRemotePatterns", () => {
  it("hợp lệ → đúng 1 pattern https + res.cloudinary.com + /<cloud>/image/upload/**", () => {
    expect(mediaRemotePatterns(CLOUD)).toEqual([
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: `/${CLOUD}/image/upload/**`,
      },
    ]);
  });

  it.each([null, undefined, "", "a/b", "co khoang trang", "a".repeat(65)])("%j → []", (cloud) =>
    expect(mediaRemotePatterns(cloud)).toEqual([]),
  );
});

// TC-767
describe("isAllowedMediaUrl", () => {
  const ok = `https://res.cloudinary.com/${CLOUD}/image/upload/c_fill,ar_16:10/sfm/venue-photo/x.webp`;

  it("URL đúng cloud → cho phép", () => expect(isAllowedMediaUrl(ok, CLOUD)).toBe(true));

  it.each([
    ["host khác", `https://evil.example/${CLOUD}/image/upload/x.webp`],
    ["http", `http://res.cloudinary.com/${CLOUD}/image/upload/x.webp`],
    ["cloud khác", "https://res.cloudinary.com/other/image/upload/x.webp"],
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:image/png;base64,AAAA"],
    ["userinfo giả host", `https://res.cloudinary.com@evil.com/${CLOUD}/image/upload/x`],
    ["host con", `https://res.cloudinary.com.evil.com/${CLOUD}/image/upload/x`],
    ["đi ra khỏi thư mục", `https://res.cloudinary.com/${CLOUD}/image/upload/../../x`],
    ["đi ra bằng %2e", `https://res.cloudinary.com/${CLOUD}/image/upload/%2e%2e/%2e%2e/x`],
    ["có cổng", `https://res.cloudinary.com:8443/${CLOUD}/image/upload/x.webp`],
    ["thiếu đường dẫn ảnh", `https://res.cloudinary.com/${CLOUD}/image/upload/`],
    ["không phải URL", "không phải url"],
  ])("%s → từ chối", (_name, url) => expect(isAllowedMediaUrl(url, CLOUD)).toBe(false));

  it("cloud chưa cấu hình → từ chối mọi URL", () => {
    expect(isAllowedMediaUrl(ok, null)).toBe(false);
  });

  it("không phải chuỗi → từ chối", () => {
    expect(isAllowedMediaUrl(undefined, CLOUD)).toBe(false);
    expect(isAllowedMediaUrl(42, CLOUD)).toBe(false);
  });
});

// TC-719: web không bao giờ có khoá bí mật của Cloudinary
describe("web không chứa khoá bí mật Cloudinary", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const SECRET = /CLOUDINARY_API_(KEY|SECRET)/;
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return walk(full);
      return /\.(ts|tsx|mjs|js)$/.test(name) && !name.includes(".test.") ? [full] : [];
    });

  it("next.config.ts, .env.example và web/src không nhắc tới khoá", () => {
    const files = [
      path.join(root, "next.config.ts"),
      path.join(root, ".env.example"),
      ...walk(path.join(root, "src")),
    ];
    const hits = files.filter((file) => SECRET.test(readFileSync(file, "utf8")));
    expect(hits).toEqual([]);
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// TC-1407, TC-1492 (venue-lightbox BR-02, BR-04): trang chi tiết cụm sân giữ Server Component + ISR, còn
// khung xem ảnh chỉ được nạp bằng import() (không import tĩnh Radix Dialog / khung xem vào JS ban đầu).

const read = (rel: string) =>
  readFileSync(path.resolve(__dirname, "..", rel), "utf8").replace(/\r\n/g, "\n");

describe("venue-photos.tsx", () => {
  const source = read("components/venue-photos.tsx");
  it("là Server Component", () => {
    expect(source).not.toMatch(/["']use client["']/);
  });
  it("không import tĩnh Radix / Dialog / khung xem", () => {
    expect(source).not.toMatch(/from "radix-ui"/);
    expect(source).not.toMatch(/from "@\/components\/ui\/dialog"/);
    expect(source).not.toMatch(/from "\.\.\/lightbox\//);
  });
});

describe("venue-photo-viewer.tsx", () => {
  const source = read("components/venue-photo-viewer.tsx");
  it("không import tĩnh Radix / Dialog / khung xem, chỉ nạp bằng import()", () => {
    expect(source).not.toMatch(/from "radix-ui"/);
    expect(source).not.toMatch(/from "@\/components\/ui\/dialog"/);
    expect(source).not.toMatch(/from "\.\.\/lightbox\//);
    expect(source).toMatch(/import\("\.\.\/lightbox\/venue-lightbox"\)/);
  });
  it("tải lười bằng next/dynamic ssr:false", () => {
    expect(source).toMatch(/dynamic\(loadLightbox,\s*\{\s*ssr:\s*false/);
  });
  it("không dangerouslySetInnerHTML", () => {
    expect(source).not.toMatch(/dangerouslySetInnerHTML/);
  });
});

describe("khung xem", () => {
  it("TC-1403: không dangerouslySetInnerHTML ở mọi file của khung xem", () => {
    for (const file of [
      "lightbox/venue-lightbox.tsx",
      "lightbox/use-zoom-gestures.ts",
      "lightbox/use-back-to-close.ts",
    ]) {
      expect(read(file)).not.toMatch(/dangerouslySetInnerHTML/);
    }
  });
});

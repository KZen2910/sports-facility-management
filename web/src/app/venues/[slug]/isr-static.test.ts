import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ui-polish-2 TC-1383 (BR-02): đổi bố cục không làm mất ISR / Server Component của trang công khai.

const web = join(__dirname, "..", "..", "..", "..");
const read = (rel: string) => readFileSync(join(web, rel), "utf8");
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");

describe("trang công khai vẫn tĩnh / ISR", () => {
  it("/venues/[slug]: revalidate = 300, không headers() / cookies() / searchParams, không 'use client'", () => {
    const page = code("src/app/venues/[slug]/page.tsx");
    expect(page).toMatch(/export const revalidate = 300;/);
    expect(page).not.toMatch(/\bheaders\(|\bcookies\(|searchParams/);
    expect(read("src/app/venues/[slug]/page.tsx")).not.toMatch(/^\s*["']use client["']/m);
  });

  it.each([
    "src/app/page.tsx",
    "src/app/venues/(list)/page.tsx",
    "src/features/browse/components/venue-card.tsx",
  ])("%s là Server Component", (rel) => {
    expect(read(rel)).not.toMatch(/^\s*["']use client["']/m);
  });

  it("PriceColumn / PriceTable là Client nhưng nhận dữ liệu từ server; link 'Xem bảng giá' là thẻ a thường", () => {
    expect(read("src/features/browse/components/price-column.tsx")).toMatch(/^"use client"/);
    const info = read("src/features/browse/components/venue-info.tsx");
    expect(info).not.toMatch(/^"use client"/);
    expect(info).toContain('href="#bang-gia"');
  });
});

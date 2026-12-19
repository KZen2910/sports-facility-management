import { describe, expect, it } from "vitest";
import { TET_COUPLETS, TET_MARGIN_PAIR, coupletPairForSlug, fnv1a32 } from "./tet-couplets";

describe("tet-couplets (N3: hàm cặp câu đối)", () => {
  it("TC-1623 FNV-1a 32-bit đúng vector mẫu", () => {
    expect(fnv1a32("")).toBe(0x811c9dc5);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("foobar")).toBe(0xbf9cf968);
  });

  it("TC-1623 thứ tự 12 id được khoá (đổi thứ tự là đổi cặp đã phát hành)", () => {
    expect(TET_COUPLETS.map((c) => c.id)).toEqual([
      "van-su-nhu-y",
      "an-khang-thinh-vuong",
      "phu-quy-vinh-hoa",
      "hoa-khi-cat-tuong",
      "tan-tai-tan-loc",
      "chuc-mung-nam-moi",
      "phuc-loc-day-nha",
      "xuan-an-khang",
      "cung-chuc-tan-xuan",
      "dac-loc-dac-tai",
      "tai-loc-doi-dao",
      "nam-moi-binh-an",
    ]);
    expect(TET_MARGIN_PAIR).toEqual({ left: "phuc-loc-day-nha", right: "an-khang-thinh-vuong" });
  });

  it("TC-1623 ổn định, trái = câu i, phải = câu (i + 8) % 12, hai câu luôn khác nhau", () => {
    const slugs = [
      "",
      "a",
      "san-bong-da-phu-my",
      "cum-san-pickleball-hoa-binh",
      "sân-có-dấu-ạ",
      "x".repeat(5000),
      ...Array.from({ length: 1000 }, (_, k) => `venue-${k * 7919}`),
    ];
    for (const slug of slugs) {
      const pair = coupletPairForSlug(slug);
      expect(coupletPairForSlug(slug)).toEqual(pair);
      const i = TET_COUPLETS.findIndex((c) => c.id === pair.left);
      expect(pair.right).toBe(TET_COUPLETS[(i + 8) % 12].id);
      expect(pair.left).not.toBe(pair.right);
      expect(i).toBe(fnv1a32(slug) % 12);
    }
  });

  it("TC-1623 mỗi câu xuất hiện ở cả hai vế khi có đủ slug (các cụm được phép trùng câu)", () => {
    const left = new Set<string>();
    for (let k = 0; k < 400; k += 1) left.add(coupletPairForSlug(`s${k}`).left);
    expect(left.size).toBe(12);
  });
});

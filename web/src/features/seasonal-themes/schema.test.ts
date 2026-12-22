import { describe, expect, it } from "vitest";
import { TET_SCOPE_DESCRIPTIONS, scopeDescription } from "./schema";

describe("TET_SCOPE_DESCRIPTIONS (tet-nang-cao Q9, TC-1735)", () => {
  it("mức Cả trang nhắc bảng giá câu đối, tiến trình đèn lồng, minh hoạ trang đặt sân, viền ô tìm sân", () => {
    expect(TET_SCOPE_DESCRIPTIONS.SITE).toContain(
      "bảng giá câu đối, tiến trình đèn lồng và minh hoạ ở trang đặt sân, viền ô tìm sân",
    );
    expect(scopeDescription("tet", "SITE")).toBe(TET_SCOPE_DESCRIPTIONS.SITE);
  });
  it("mức Cả trang + hiệu ứng nhắc ô giờ bao lì xì mở nắp; mô tả cũ không mất", () => {
    expect(TET_SCOPE_DESCRIPTIONS.SITE_FX).toContain("ô giờ kiểu bao lì xì mở nắp khi chọn");
    expect(TET_SCOPE_DESCRIPTIONS.SITE_FX).toContain("cánh mai rơi");
    expect(TET_SCOPE_DESCRIPTIONS.SITE).toContain("câu đối, dấu triện trên vé");
  });
  it("TC-1736 mức Cả trang thêm phần PR B nhưng vẫn giữ nguyên phần PR A", () => {
    const text = scopeDescription("tet", "SITE")!;
    expect(text).toContain(
      "bông mai trên logo, đèn lồng dưới thanh điều hướng, chân trang và minh hoạ đầu trang khu làm việc",
    );
    expect(text).toContain(
      "bảng giá câu đối, tiến trình đèn lồng và minh hoạ ở trang đặt sân, viền ô tìm sân",
    );
    expect(text).toContain("câu đối, dấu triện trên vé");
  });
});

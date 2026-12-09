import { describe, expect, it } from "vitest";
import {
  confirmDetail,
  confirmTitle,
  courtMeta,
  doneDetail,
  doneTitle,
  groupErrors,
  joinNames,
  newDaySummary,
  replaceDaySummary,
  summarySentence,
  warningLine,
} from "./copy";
import { COURT_1, COURT_2, COURT_3, PREVIEW_ERRORS, PREVIEW_OK } from "./test-support";

describe("excel-import TC-K17 câu tóm tắt", () => {
  it("F-OK", () => {
    expect(summarySentence(PREVIEW_OK.summary)).toBe(
      "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên",
    );
  });
  it("chỉ thêm sân: không vế Thay, không '0 sân con'", () => {
    const text = summarySentence({ ...PREVIEW_OK.summary, courtsReplaced: 0, courtsUnchanged: 0 });
    expect(text).toBe("Thêm 1 sân con");
    expect(summarySentence({ ...PREVIEW_OK.summary, courtsCreated: 0 })).not.toMatch(/Thêm|\b0 /);
  });
  it("dòng cảnh báo", () => {
    expect(warningLine(2)).toBe("2 cảnh báo · vẫn xác nhận được");
    expect(warningLine(0)).toBeNull();
  });
});

describe("excel-import TC-K21 câu hộp thoại (QA-14)", () => {
  it("F-OK", () => {
    expect(confirmTitle(PREVIEW_OK.summary)).toBe("Thêm 1 sân con và thay bảng giá của 2 sân con?");
    expect(confirmDetail(PREVIEW_OK.courts)).toBe(
      "Thay bảng giá 7 ngày của Sân 1 và Sân 3. Sân 2 không đổi.",
    );
  });
  it("ghép theo phần có thật", () => {
    expect(confirmTitle({ ...PREVIEW_OK.summary, courtsReplaced: 0 })).toBe("Thêm 1 sân con?");
    expect(confirmTitle({ ...PREVIEW_OK.summary, courtsCreated: 0, courtsReplaced: 1 })).toBe(
      "Thay bảng giá của 1 sân con?",
    );
    expect(confirmDetail([COURT_1])).toBe("Thay bảng giá 7 ngày của Sân 1.");
    expect(confirmDetail([COURT_2])).toBe("Sân 2 không đổi.");
  });
  it("nhiều tên thì rút gọn", () => {
    expect(joinNames(["A", "B", "C", "D", "E"])).toBe("A, B, C và 2 sân khác");
    expect(joinNames(["A", "B", "C"])).toBe("A, B và C");
  });
});

describe("kết quả, thẻ sân, lỗi", () => {
  it("thành công", () => {
    const result = { venueId: 7, courtsCreated: 1, courtsReplaced: 2, rulesWritten: 28 };
    expect(doneTitle(result)).toBe("Đã nhập: 1 sân con mới, bảng giá của 2 sân con");
    expect(doneDetail(result)).toBe("28 khung giá đã được ghi.");
    expect(doneTitle({ ...result, courtsCreated: 0, courtsReplaced: 1 })).toBe(
      "Đã nhập: bảng giá của 1 sân con",
    );
  });
  it("meta thẻ sân", () => {
    expect(courtMeta(COURT_1)).toBe("Pickleball · thay 21 khung bằng 14 khung");
    expect(courtMeta(COURT_3)).toBe("Pickleball · mới, 14 khung");
    expect(courtMeta(COURT_2)).toBe(
      "Pickleball · không có dòng trong sheet Bảng giá, giữ nguyên bảng giá",
    );
  });
  it("tóm tắt ngày", () => {
    expect(replaceDaySummary(3, 2)).toBe("Trước 3 khung · Sau 2 khung");
    expect(replaceDaySummary(null, 2)).toBe("Sau 2 khung");
    expect(newDaySummary(COURT_3.days[1])).toMatch(/^2 khung · 200\.000.₫ – 300\.000.₫$/);
  });
  it("nhóm lỗi theo sheet, sắp theo dòng; đếm dòng", () => {
    const groups = groupErrors(PREVIEW_ERRORS.errors);
    expect(groups.map((g) => [g.sheet, g.rows])).toEqual([
      ["Sân con", 1],
      ["Bảng giá", 4],
    ]);
    expect(groups[1].items.map((i) => i.row)).toEqual([3, 12, 15, 15, 20]);
  });
});

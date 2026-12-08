import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import {
  cellText,
  parseCourtName,
  parseDay,
  parsePrice,
  parseSportName,
  parseTime,
} from "./imports.cells";
import type { RawCell } from "./xlsxReader";

// excel-import TC-A01..A18 (unit): ô → giá trị. Lặp với 4 múi giờ: giờ và giá không được phụ thuộc Date.

const s = (text: string | null, formula = false): RawCell => ({ kind: "string", text, formula });
const n = (text: string | null, formula = false): RawCell => ({ kind: "number", text, formula });
const raw = (kind: RawCell["kind"], text: string | null, formula = false): RawCell => ({
  kind,
  text,
  formula,
});

const PRICE_RANGE = "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫";
const TIME_STEP = "Giờ phải là mốc 00 hoặc 30 phút";
const NO_RESULT = "Ô chứa công thức chưa có kết quả, vui lòng dán dạng giá trị (Paste Values)";

const msg = (r: { ok: boolean; message?: string }) => (r.ok ? "ok" : r.message);
const val = <T>(r: { ok: true; value: T } | { ok: false; message: string }): T | string =>
  r.ok ? r.value : r.message;

describe.each(["UTC", "America/New_York", "Asia/Tokyo", "Asia/Ho_Chi_Minh"])(
  "excel-import nhóm A (TZ=%s)",
  (tz) => {
    const previous = process.env["TZ"];
    beforeAll(() => {
      process.env["TZ"] = tz;
    });
    afterAll(() => {
      if (previous === undefined) delete process.env["TZ"];
      else process.env["TZ"] = previous;
    });

    it("TC-A01: giờ chữ hợp lệ chuẩn hoá HH:mm (không đổi sang Date)", () => {
      const start: [string, string][] = [
        ["6:00", "06:00"],
        ["06:00", "06:00"],
        ["6:30", "06:30"],
        ["00:00", "00:00"],
        ["23:30", "23:30"],
        [" 18:00 ", "18:00"],
        ["18:00".normalize("NFD"), "18:00"],
      ];
      for (const [input, expected] of start) {
        expect(val(parseTime(s(input), "start"))).toBe(expected);
      }
      expect(val(parseTime(s("24:00"), "end"))).toBe("24:00");
    });

    it("TC-A02: giờ chữ sai → câu mốc 30 phút; không ném lỗi", () => {
      for (const input of ["17:15", "17:45", "6", "6:5", "25:00", "18:60", "abc", "18h", "24:30"]) {
        expect(msg(parseTime(s(input), "start"))).toBe(TIME_STEP);
      }
      expect(msg(parseTime(s("24:00"), "start"))).toBe(TIME_STEP);
      expect(msg(parseTime(s(null), "start"))).toBe(TIME_STEP);
      // 00:00 ở cột kết thúc là giờ hợp lệ về định dạng; "kết thúc sau bắt đầu" kiểm ở imports.plan
      expect(val(parseTime(s("00:00"), "end"))).toBe("00:00");
    });

    it("TC-A03: giờ kiểu số → HH:mm (nhân 1440, có kiểm sai số)", () => {
      const cases: [string, "start" | "end", string][] = [
        ["0.75", "start", "18:00"],
        ["0.25", "start", "06:00"],
        ["0.7708333333333334", "start", "18:30"],
        ["0", "start", "00:00"],
        ["1", "end", "24:00"],
        ["0.9791666666666666", "end", "23:30"],
      ];
      for (const [text, kind, expected] of cases) {
        expect(val(parseTime(n(text), kind))).toBe(expected);
      }
    });

    it("TC-A04: giờ kiểu số không quy về phút nguyên / có phần ngày → lỗi mốc 30 phút (QA-5)", () => {
      for (const text of ["0.7500001", "0.76", "45000.5", "-0.1", "1.5", "0.0001"]) {
        expect(msg(parseTime(n(text), "start"))).toBe(TIME_STEP);
      }
      expect(msg(parseTime(n("1"), "start"))).toBe(TIME_STEP);
      // sai số dấu phẩy động nhỏ hơn 1e-6 phút vẫn là 18:30
      expect(val(parseTime(n("0.7708333333"), "start"))).toBe("18:30");
    });

    it("TC-A05: giá hợp lệ → Decimal đúng, kể cả dạng khoa học (QA-6)", () => {
      const cases: [string, string][] = [
        ["10000", "10000"],
        ["300000", "300000"],
        ["10000000", "10000000"],
        ["300000.0", "300000"],
        ["3E5", "300000"],
        ["1E7", "10000000"],
      ];
      for (const [text, expected] of cases) {
        const r = parsePrice(n(text));
        expect(r.ok && r.value instanceof Prisma.Decimal && r.value.toFixed(0)).toBe(expected);
      }
    });

    it("TC-A06: giá sai → câu giới hạn giá; 300000.0000000001 bị từ chối, không làm tròn", () => {
      for (const text of [
        "0",
        "5000",
        "9999",
        "10001",
        "10000001",
        "300500",
        "300000.5",
        "300000.0000000001",
        "-300000",
        "1e308",
        "NaN",
        "Infinity",
        "0x2710",
      ]) {
        expect(msg(parsePrice(n(text)))).toBe(PRICE_RANGE);
      }
    });

    it("TC-A08: ô giá chữ → 'Giá phải là ô số'; trống / khoảng trắng → 'Vui lòng nhập giá'", () => {
      for (const text of ["300.000", "300000", "300.000 ₫", " 300000 "]) {
        expect(msg(parsePrice(s(text)))).toBe("Giá phải là ô số");
      }
      expect(msg(parsePrice(null))).toBe("Vui lòng nhập giá");
      expect(msg(parsePrice(s("   ")))).toBe("Vui lòng nhập giá");
      expect(msg(parsePrice(n(null)))).toBe("Vui lòng nhập giá");
    });

    it("TC-A09: công thức dùng <v> đã lưu, KHÔNG tính lại", () => {
      expect(val(parsePrice(n("300000", true)))).toEqual(new Prisma.Decimal(300000));
      // `1+1` nhưng kết quả lưu 300000: không thành 2
      expect(val(parsePrice(n("300000", true)))).not.toEqual(new Prisma.Decimal(2));
    });

    it("TC-A10: công thức không có <v> → lỗi 'chưa có kết quả' ở mọi cột", () => {
      const noValue = n(null, true);
      const noValueStr = s(null, true);
      expect(msg(parsePrice(noValue))).toBe(NO_RESULT);
      expect(msg(parseTime(noValue, "start"))).toBe(NO_RESULT);
      expect(msg(parseDay(noValueStr))).toBe(NO_RESULT);
      expect(msg(parseCourtName(noValueStr))).toBe(NO_RESULT);
      expect(msg(parseSportName(noValueStr))).toBe(NO_RESULT);
    });

    it("TC-A11: công thức cho kết quả chữ (t=str) → dùng <v>", () => {
      expect(val(parseCourtName(s("Sân 1", true)))).toBe("Sân 1");
    });

    it("TC-A12: ô lỗi công thức (#N/A…) → câu riêng, không nhầm sang câu khác", () => {
      for (const text of ["#N/A", "#DIV/0!", "#REF!", "#VALUE!"]) {
        for (const formula of [false, true]) {
          const cell = raw("error", text, formula);
          expect(msg(parsePrice(cell))).toBe(
            "Ô có lỗi công thức (#N/A…), vui lòng sửa trong Excel",
          );
          expect(msg(parseDay(cell))).toBe("Ô có lỗi công thức (#N/A…), vui lòng sửa trong Excel");
        }
      }
    });

    it("TC-A13: ô logic / ngày → 'Ô có kiểu dữ liệu không hợp lệ'", () => {
      for (const cell of [raw("boolean", "1"), raw("date", "2026-12-05T00:00:00Z")]) {
        expect(msg(parsePrice(cell))).toBe("Ô có kiểu dữ liệu không hợp lệ");
        expect(msg(parseTime(cell, "start"))).toBe("Ô có kiểu dữ liệu không hợp lệ");
        expect(msg(parseCourtName(cell))).toBe("Ô có kiểu dữ liệu không hợp lệ");
      }
    });

    it("TC-A14: 'Thứ' → 1..6, Chủ nhật = 0; sai → câu của design", () => {
      const ok: [string, number][] = [
        ["Thứ 2", 1],
        ["Thứ 3", 2],
        ["Thứ 4", 3],
        ["Thứ 5", 4],
        ["Thứ 6", 5],
        ["Thứ 7", 6],
        ["Chủ nhật", 0],
        ["chủ nhật", 0],
        ["Chủ Nhật", 0],
        [" THỨ 3 ", 2],
        ["Thứ 2".normalize("NFD"), 1],
      ];
      for (const [text, day] of ok) expect(val(parseDay(s(text)))).toBe(day);
      for (const text of ["CN", "Thứ 8", "Thứ 1", "2", "Monday", "Thu 2"]) {
        expect(msg(parseDay(s(text)))).toBe("Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật");
      }
      expect(msg(parseDay(null))).toBe("Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật");
    });

    it("TC-A15: chữ NFC + trim; 1.000 ký tự hợp lệ, 1.001 → 'Ô quá dài'; khoảng trắng = trống", () => {
      expect(val(cellText(s("  Sân 1  ".normalize("NFD"))))).toBe("Sân 1".normalize("NFC"));
      expect(cellText(s("a".repeat(1000)))).toEqual({ ok: true, value: "a".repeat(1000) });
      expect(msg(cellText(s("a".repeat(1001))))).toBe("Ô quá dài (tối đa 1.000 ký tự)");
      expect(cellText(s("   "))).toEqual({ ok: true, value: null });
    });

    it("TC-A16: tên sân và môn", () => {
      expect(msg(parseCourtName(null))).toBe("Vui lòng nhập tên sân con");
      expect(msg(parseCourtName(s("   ")))).toBe("Vui lòng nhập tên sân con");
      expect(val(parseCourtName(s("A")))).toBe("A");
      expect(val(parseCourtName(s("a".repeat(50))))).toBe("a".repeat(50));
      expect(msg(parseCourtName(s("a".repeat(51))))).toBe("Tên sân con tối đa 50 ký tự");
      // 50 chữ có dấu dạng NFD: đếm sau khi đổi NFC
      expect(val(parseCourtName(s("ệ".normalize("NFD").repeat(50))))).toBe("ệ".repeat(50));
      expect(msg(parseSportName(null))).toBe("Vui lòng chọn môn");
      expect(msg(parseSportName(s("  ")))).toBe("Vui lòng chọn môn");
    });

    it("TC-A17: shared string / inlineStr đã ghép ở bộ đọc; chỉ số vượt bảng → kiểu không hợp lệ", () => {
      expect(msg(parseCourtName(raw("invalid", null)))).toBe("Ô có kiểu dữ liệu không hợp lệ");
    });

    it("TC-A18: ô số giữ chuỗi gốc; <v> rỗng = ô trống; số ở cột tên là chữ, ở 'Thứ' là lỗi", () => {
      expect(val(cellText(n("300000")))).toBe("300000");
      expect(cellText(n(null))).toEqual({ ok: true, value: null });
      expect(val(parseCourtName(n("300000")))).toBe("300000");
      expect(msg(parseDay(n("2")))).toBe("Thứ phải là Thứ 2 … Thứ 7 hoặc Chủ nhật");
    });
  },
);

describe("excel-import TC-A19: chuỗi số độc hại không gây ReDoS (C-1)", () => {
  it("2.000 ô số độc hại (999 chữ số + 'x') được xử lý < 200 ms và báo lỗi như số không hợp lệ", () => {
    const evil = n(`${"1".repeat(999)}x`);
    const began = performance.now();
    for (let i = 0; i < 2000; i++) {
      expect(parsePrice(evil).ok).toBe(false);
      parseTime(evil, "start");
    }
    expect(performance.now() - began).toBeLessThan(200);
    expect(msg(parsePrice(evil))).toBe(PRICE_RANGE);
  });

  it("chuỗi số dài hơn 40 ký tự bị từ chối kể cả khi đúng cú pháp; 40 ký tự trở xuống vẫn xét như cũ", () => {
    expect(msg(parsePrice(n("1".repeat(41))))).toBe(PRICE_RANGE);
    expect(msg(parsePrice(n(`300000.${"0".repeat(33)}`)))).toBe("ok");
    expect(msg(parsePrice(n(`300000.${"0".repeat(34)}`)))).toBe(PRICE_RANGE);
  });
});

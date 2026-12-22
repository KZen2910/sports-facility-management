import { describe, expect, it } from "vitest";
import {
  TET_ART_YEARS,
  TET_CALENDAR,
  currentOrNextTet,
  inTetWindow,
  tetArtCompact,
  tetTableRunway,
  tetWindowOf,
  tetWindowsCompact,
  tetZodiacKey,
  type DateKey,
} from "./tet-calendar";
import { TET_NAMES } from "./tet-names";
import { lunarToSolar } from "./testing/tet-lunar-reference";

// Đối chiếu bảng ngày Tết với thuật toán âm lịch Hồ Ngọc Đức (chỉ nằm trong test, không vào bundle).
// Bảng theo lịch VIỆT NAM (UTC+7); 2030 lệch lịch Trung Quốc (UTC+8) nên đừng "sửa" bảng theo lịch TQ.

const key = (d: { year: number; month: number; day: number }): DateKey =>
  d.year * 10000 + d.month * 100 + d.day;
const dayMs = (k: DateKey) =>
  Date.UTC(Math.floor(k / 10000), Math.floor((k % 10000) / 100) - 1, k % 100);
/** Mốc giờ VN (UTC+7) → Date. */
const vn = (iso: string) => new Date(`${iso}+07:00`);

const CAN = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
const CHI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];
const ANIMAL = [
  "Chuột",
  "Trâu",
  "Hổ",
  "Mèo",
  "Rồng",
  "Rắn",
  "Ngựa",
  "Dê",
  "Khỉ",
  "Gà",
  "Chó",
  "Lợn",
];

describe("TET_CALENDAR", () => {
  it("TC-1525 khớp thuật toán Hồ Ngọc Đức (múi giờ 7) từng dòng: 23 tháng Chạp và mùng 1", () => {
    expect(TET_CALENDAR).toHaveLength(10);
    for (const entry of TET_CALENDAR) {
      expect(key(lunarToSolar(1, 1, entry.year, 7)), `mùng 1 ${entry.year}`).toBe(entry.day1);
      expect(key(lunarToSolar(23, 12, entry.year - 1, 7)), `23 Chạp ${entry.year}`).toBe(
        entry.chap23,
      );
    }
    const first = TET_CALENDAR[0];
    expect(first).toMatchObject({ year: 2027, chap23: 20270130, day1: 20270206, day7: 20270212 });
    expect(TET_NAMES[2027]).toBe("Đinh Mùi");
    expect(ANIMAL[(2027 + 8) % 12]).toBe("Dê");
    expect(tetWindowOf(first)).toEqual({ start: 20270130, end: 20270212 });
  });

  it("TC-1526 chỉ 2030 lệch lịch Trung Quốc (UTC+8): VN 02/02, TQ 03/02", () => {
    const diff = TET_CALENDAR.filter(
      (entry) => key(lunarToSolar(1, 1, entry.year, 8)) !== entry.day1,
    ).map((entry) => entry.year);
    expect(diff).toEqual([2030]);
    expect(TET_CALENDAR.find((e) => e.year === 2030)?.day1).toBe(20300202);
    expect(key(lunarToSolar(1, 1, 2030, 8))).toBe(20300203);
    // Kiểm chứng thuật toán bằng tiền lệ đã biết (design mục 5)
    expect(key(lunarToSolar(1, 1, 1985, 7))).toBe(19850121);
    expect(key(lunarToSolar(1, 1, 1985, 8))).toBe(19850220);
  });

  it("TC-1527 bất biến: khoảng ngày, năm tăng dần, can chi và con giáp đúng chu kỳ 60", () => {
    let previous = 0;
    for (const entry of TET_CALENDAR) {
      expect(entry.year).toBeGreaterThan(previous);
      previous = entry.year;
      const month = Math.floor(entry.day1 / 100) % 100;
      const md = month * 100 + (entry.day1 % 100);
      expect(md).toBeGreaterThanOrEqual(121);
      expect(md).toBeLessThanOrEqual(220);
      const gap = (dayMs(entry.day1) - dayMs(entry.chap23)) / 86_400_000;
      expect([7, 8]).toContain(gap);
      expect(`${CAN[(entry.year + 6) % 10]} ${CHI[(entry.year + 8) % 12]}`).toBe(
        TET_NAMES[entry.year],
      );
      expect((dayMs(entry.day7) - dayMs(entry.day1)) / 86_400_000).toBe(6);
      expect(entry.chap23 && entry.day1 && entry.day7).toBeTruthy();
    }
  });

  it("tên can chi đủ cho mọi năm trong bảng và không thừa", () => {
    expect(Object.keys(TET_NAMES).map(Number)).toEqual(TET_CALENDAR.map((entry) => entry.year));
  });

  it("TC-1528 bảng còn ít nhất 2 năm Tết phía trước (đỏ khi sắp hết: cập nhật theo hướng dẫn đầu lib/tet-calendar.ts)", () => {
    const runway = tetTableRunway(new Date());
    expect(
      runway,
      "Bảng ngày Tết còn < 2 năm. Thêm các năm mới vào TET_CALENDAR (lib/tet-calendar.ts) theo thuật toán Hồ Ngọc Đức, múi giờ 7 (https://www.informatik.uni-leipzig.de/~duc/amlich/) hoặc lịch vạn niên Việt Nam; xem hướng dẫn đầu file.",
    ).toBeGreaterThanOrEqual(2);
    // Bộ dò hoạt động: giả lập đầu 2035 (sau Tết 2035 còn đúng 1 năm) và sau 2036 thì báo thiếu
    expect(tetTableRunway(vn("2035-03-01T00:00:00"))).toBe(1);
    expect(tetTableRunway(vn("2036-03-01T00:00:00"))).toBe(0);
    expect(tetTableRunway(vn("2026-12-18T00:00:00"))).toBe(10);
  });

  it("TC-1529 currentOrNextTet tại các mốc", () => {
    const at = (iso: string) => TET_NAMES[currentOrNextTet(vn(iso))?.year ?? 0];
    expect(at("2026-12-18T09:00:00")).toBe("Đinh Mùi");
    expect(at("2027-02-12T23:59:59")).toBe("Đinh Mùi");
    expect(at("2027-02-13T00:00:00")).toBe("Mậu Thân");
    expect(at("2036-02-04T00:00:00")).toBeUndefined();
    expect(at("2037-01-01T00:00:00")).toBeUndefined();
    expect(at("2036-01-25T00:00:00")).toBe("Bính Thìn");
  });

  it("TC-1530 tetZodiacKey: chỉ 2027 có bộ hình; bảng rút gọn cho script ≤ 1 KB", () => {
    expect(TET_ART_YEARS).toEqual({ 2027: "dinh-mui" });
    expect(tetZodiacKey(vn("2026-12-18T00:00:00"))).toBe("dinh-mui");
    expect(tetZodiacKey(vn("2027-02-05T00:00:00"))).toBe("dinh-mui");
    for (const year of [2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036]) {
      const entry = TET_CALENDAR.find((e) => e.year === year)!;
      expect(
        tetZodiacKey(
          vn(
            `${year}-${String(Math.floor(entry.day1 / 100) % 100).padStart(2, "0")}-${String(entry.day1 % 100).padStart(2, "0")}T12:00:00`,
          ),
        ),
      ).toBeUndefined();
    }
    expect(tetZodiacKey(vn("2037-01-01T00:00:00"))).toBeUndefined();
    const compact = JSON.stringify([tetWindowsCompact(), tetArtCompact()]);
    expect(compact.length).toBeLessThanOrEqual(1024);
    expect(tetWindowsCompact()[0]).toEqual([20270130, 20270212]);
  });

  it("biên khoảng hiện theo giờ VN (AC-02.1), không phụ thuộc múi giờ máy", () => {
    expect(inTetWindow(vn("2027-01-29T23:59:59"))).toBe(false);
    expect(inTetWindow(vn("2027-01-30T00:00:00"))).toBe(true);
    expect(inTetWindow(vn("2027-02-12T23:59:59"))).toBe(true);
    expect(inTetWindow(vn("2027-02-13T00:00:00"))).toBe(false);
    // sát biên theo UTC: 16:59:59Z = 23:59:59 VN
    expect(inTetWindow(new Date("2027-01-29T16:59:59Z"))).toBe(false);
    expect(inTetWindow(new Date("2027-01-29T17:00:00Z"))).toBe(true);
  });
});

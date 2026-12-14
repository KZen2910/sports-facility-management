import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma } from "../generated/prisma/client";
import {
  formatDate,
  formatDateTimeDateFirst,
  formatDateTimeVn,
  formatRecurrence,
  formatSlot,
  formatTimeRange,
  formatVnd,
  formatWeekdayDate,
  vnDateString,
} from "./vnFormat";

// email TC-095 (BE-2): định dạng VN phía API cho nội dung email; không phụ thuộc múi giờ máy.

const NBSP = " ";
const vn = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

describe("email TC-095 – vnFormat", () => {
  const originalTz = process.env["TZ"];
  beforeAll(() => {
    // Máy chạy ở múi giờ khác VN: kết quả vẫn theo Asia/Ho_Chi_Minh
    process.env["TZ"] = "America/New_York";
  });
  afterAll(() => {
    if (originalTz === undefined) delete process.env["TZ"];
    else process.env["TZ"] = originalTz;
  });

  it.each([
    [270000, `270.000${NBSP}₫`],
    [0, `0${NBSP}₫`],
    [1234567, `1.234.567${NBSP}₫`],
    ["90000.00", `90.000${NBSP}₫`],
    [new Prisma.Decimal("90000.00"), `90.000${NBSP}₫`],
  ])("formatVnd(%s) → %s (khoảng trắng U+00A0 như web)", (input, expected) => {
    expect(formatVnd(input)).toBe(expected);
  });

  // review admin-dashboard "Nên sửa 3": chuỗi số nguyên qua BigInt như web/src/lib/format.ts
  it.each([
    ["99999999999999999", `99.999.999.999.999.999${NBSP}₫`], // Number làm tròn thành ...000
    ["123456789012345678901", `123.456.789.012.345.678.901${NBSP}₫`],
    ["-0", `0${NBSP}₫`],
    ["0", `0${NBSP}₫`],
    [" 120000 ", `120.000${NBSP}₫`],
    ["-50000", `-50.000${NBSP}₫`],
    [new Prisma.Decimal("99999999999999999"), `99.999.999.999.999.999${NBSP}₫`],
  ])("formatVnd chuỗi số nguyên %s → %s (BigInt, đúng từng chữ số)", (input, expected) => {
    expect(formatVnd(input)).toBe(expected);
  });

  it("formatVnd giá trị sai → —", () => {
    expect(formatVnd("")).toBe("—");
    expect(formatVnd("abc")).toBe("—");
  });

  it.each([
    ["2026-11-23", "Thứ Hai 23/11/2026"],
    ["2026-11-24", "Thứ Ba 24/11/2026"],
    ["2026-11-25", "Thứ Tư 25/11/2026"],
    ["2026-11-26", "Thứ Năm 26/11/2026"],
    ["2026-11-27", "Thứ Sáu 27/11/2026"],
    ["2026-11-28", "Thứ Bảy 28/11/2026"],
    ["2026-11-29", "Chủ nhật 29/11/2026"],
  ])("formatWeekdayDate(%s) → %s", (date, expected) => {
    expect(formatWeekdayDate(date)).toBe(expected);
    // Cùng ngày VN nhưng truyền Date (giữa ngày)
    expect(formatWeekdayDate(vn(date, "12:00"))).toBe(expected);
  });

  it("thời điểm 00:30 VN (17:30Z hôm trước) tính thứ theo ngày VN", () => {
    const start = new Date("2026-11-28T17:30:00.000Z");
    expect(vnDateString(start)).toBe("2026-11-29");
    expect(formatWeekdayDate(start)).toBe("Chủ nhật 29/11/2026");
    expect(formatDate(start)).toBe("29/11/2026");
  });

  it("formatTimeRange: 18:00 – 19:30; kết thúc nửa đêm ghi 24:00, không đổi ngày", () => {
    expect(formatTimeRange(vn("2026-11-28", "18:00"), vn("2026-11-28", "19:30"))).toBe(
      "18:00 – 19:30",
    );
    const start = new Date("2026-11-28T16:00:00.000Z"); // 23:00 VN 28/11
    const end = new Date("2026-11-28T17:00:00.000Z"); // 00:00 VN 29/11
    expect(formatTimeRange(start, end)).toBe("23:00 – 24:00");
    expect(formatSlot(start, end)).toBe("Thứ Bảy 28/11/2026, 23:00 – 24:00");
  });

  it("formatDateTimeVn: hạn huỷ / huỷ lúc '18:00 27/11/2026'", () => {
    expect(formatDateTimeVn(vn("2026-11-27", "18:00"))).toBe("18:00 27/11/2026");
    expect(formatDateTimeVn(new Date("2026-12-31T16:30:00.000Z"))).toBe("23:30 31/12/2026");
  });

  it("formatDateTimeDateFirst: '27/11/2026 18:00', sai → '—'", () => {
    expect(formatDateTimeDateFirst(vn("2026-11-27", "18:00"))).toBe("27/11/2026 18:00");
    expect(formatDateTimeDateFirst(new Date("2026-12-31T16:30:00.000Z"))).toBe("31/12/2026 23:30");
    expect(formatDateTimeDateFirst("không phải ngày")).toBe("—");
  });

  it("formatRecurrence: 'Thứ Ba hằng tuần, 18:00 – 19:30'", () => {
    expect(formatRecurrence(2, "18:00", "19:30")).toBe("Thứ Ba hằng tuần, 18:00 – 19:30");
    expect(formatRecurrence(0, "23:00", "24:00")).toBe("Chủ nhật hằng tuần, 23:00 – 24:00");
  });

  it("giá trị sai → —", () => {
    expect(formatDate("x")).toBe("—");
    expect(formatWeekdayDate("2026-02-30")).toBe("—");
    // Ngày không đủ 2 chữ số: "—" như web, không để new Date đọc theo múi giờ máy (FE-1)
    expect(formatWeekdayDate("2026-1-5")).toBe("—");
    expect(formatTimeRange("x", "y")).toBe("—");
  });
});

import { describe, expect, it } from "vitest";
import { formatDate, formatVnd } from "../../lib/vnFormat";
import { displayDate, endHhmmOf, hhmmOf, toInstant } from "./tools/vn-time";

// TC-106: kết quả tool dùng lib/vnFormat và helper giờ VN: không AM/PM, không số lẻ, không phụ thuộc TZ.
describe.each(["UTC", "America/New_York"])("TC-106 định dạng kết quả tool (TZ=%s)", (tz) => {
  it("tiền 120.000 ₫, 0 ₫, 1.250.000 ₫ (dấu cách không ngắt trước ₫)", () => {
    process.env["TZ"] = tz;
    expect(formatVnd("120000")).toBe("120.000\u00a0₫");
    expect(formatVnd("0")).toBe("0\u00a0₫");
    expect(formatVnd("1250000")).toBe("1.250.000\u00a0₫");
    expect(formatVnd("120000")).not.toMatch(/[.,]\d{2}\b(?!\d)/);
  });

  it("ngày dd/MM/yyyy, giờ HH:mm 24h theo giờ VN", () => {
    process.env["TZ"] = tz;
    expect(displayDate("2026-12-11")).toBe("11/12/2026");
    const start = toInstant("2026-12-11", "18:00");
    expect(start.toISOString()).toBe("2026-12-11T11:00:00.000Z");
    expect(hhmmOf(start)).toBe("18:00");
    expect(formatDate(start)).toBe("11/12/2026");
  });

  it("00:00, 23:30 và 24:00 (nửa đêm, ADR-0004)", () => {
    process.env["TZ"] = tz;
    const midnight = toInstant("2026-12-11", "00:00");
    expect(hhmmOf(midnight)).toBe("00:00");
    const late = toInstant("2026-12-11", "23:30");
    expect(hhmmOf(late)).toBe("23:30");
    const end = toInstant("2026-12-11", "24:00");
    expect(end.toISOString()).toBe("2026-12-11T17:00:00.000Z");
    expect(endHhmmOf(late, end)).toBe("24:00");
    expect(endHhmmOf(toInstant("2026-12-11", "18:00"), toInstant("2026-12-11", "20:00"))).toBe(
      "20:00",
    );
    expect(`${hhmmOf(late)}`).not.toMatch(/AM|PM/i);
  });

  it("dọn TZ", () => {
    delete process.env["TZ"];
  });
});

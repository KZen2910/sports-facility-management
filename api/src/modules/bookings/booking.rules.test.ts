import { afterEach, describe, expect, it } from "vitest";
import { AppError } from "../../lib/errors";
import { assertBookingWindow, assertWithinOpeningHours } from "./booking.rules";

// Hàm thuần của đặt sân (design booking 2.2): booking TC-042, TC-100..TC-102.
// "Bây giờ" mặc định: Thứ Năm 12/11/2026 14:10 giờ VN = 07:10Z.

const NOW = new Date("2026-11-12T07:10:00.000Z");
const MIN = 60_000;

// Giờ VN "yyyy-MM-ddTHH:mm" → Date
const vn = (local: string) => new Date(`${local}:00+07:00`);
const span = (startLocal: string, minutes: number): [Date, Date] => {
  const s = vn(startLocal);
  return [s, new Date(s.getTime() + minutes * MIN)];
};

const codeOf = (fn: () => void): string | null => {
  try {
    fn();
    return null;
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(422);
    return (err as AppError).code;
  }
};

const windowCode = ([s, e]: [Date, Date], now = NOW) =>
  codeOf(() => assertBookingWindow(s, e, now));

const ORIGINAL_TZ = process.env["TZ"];
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env["TZ"];
  else process.env["TZ"] = ORIGINAL_TZ;
});

describe("assertBookingWindow – thời lượng (TC-100)", () => {
  it.each([
    [60, null],
    [240, null],
    [59, "INVALID_DURATION"],
    [241, "INVALID_DURATION"],
    [30, "INVALID_DURATION"],
    [270, "INVALID_DURATION"],
  ])("ngày mai 18:00 dài %i phút → %s", (minutes, code) => {
    expect(windowCode(span("2026-11-13T18:00", minutes))).toBe(code);
  });

  it("thông báo tiếng Việt", () => {
    const [s, e] = span("2026-11-13T18:00", 30);
    expect(() => assertBookingWindow(s, e, NOW)).toThrow("Mỗi lần đặt từ 1 đến 4 giờ");
  });
});

describe.each(["UTC", "Asia/Ho_Chi_Minh", "America/New_York"])(
  "assertBookingWindow – now và 14 ngày (TC-101), TZ=%s",
  (tz) => {
    it("biên now, +0, +13, +14", () => {
      process.env["TZ"] = tz;
      const at = (d: Date): [Date, Date] => [d, new Date(d.getTime() + 60 * MIN)];
      expect(windowCode(at(NOW))).toBe("PAST_TIME"); // startAt = now
      expect(windowCode(at(new Date(NOW.getTime() - 30 * MIN)))).toBe("PAST_TIME");
      expect(windowCode(at(new Date(NOW.getTime() + 20 * MIN)))).toBeNull();
      expect(windowCode(span("2026-11-12T18:00", 60))).toBeNull(); // +0
      expect(windowCode(span("2026-11-25T23:30", 60))).toBeNull(); // +13 23:30 VN
      expect(windowCode(span("2026-11-26T00:00", 60))).toBe("OUT_OF_BOOKING_WINDOW"); // +14
      expect(windowCode(span("9999-12-31T10:00", 60))).toBe("OUT_OF_BOOKING_WINDOW");
    });

    it("biên nửa đêm VN của now: 26/11 hợp lệ lúc 00:00 13/11, lỗi lúc 23:59:59.999 12/11", () => {
      process.env["TZ"] = tz;
      const s = span("2026-11-26T00:00", 60);
      expect(windowCode(s, new Date("2026-11-12T16:59:59.999Z"))).toBe("OUT_OF_BOOKING_WINDOW");
      expect(windowCode(s, new Date("2026-11-12T17:00:00.000Z"))).toBeNull();
    });
  },
);

describe("assertBookingWindow – thứ tự 2 → 3 → 4 (TC-042)", () => {
  it("300 phút hôm qua → INVALID_DURATION; hôm qua → PAST_TIME; 300 phút +20 → INVALID_DURATION", () => {
    expect(windowCode(span("2026-11-11T18:00", 300))).toBe("INVALID_DURATION");
    expect(windowCode(span("2026-11-11T18:00", 60))).toBe("PAST_TIME");
    expect(windowCode(span("2026-12-02T18:00", 300))).toBe("INVALID_DURATION");
  });
});

describe("assertWithinOpeningHours (TC-102, BR-04)", () => {
  const hoursCode = (open: string, close: string, startLocal: string, minutes: number) => {
    const [s, e] = span(startLocal, minutes);
    return codeOf(() => assertWithinOpeningHours(s, e, open, close));
  };
  const OUT = "OUTSIDE_OPENING_HOURS";

  it.each([
    ["06:00", "23:00", "2026-11-13T06:00", 60, null],
    ["06:00", "23:00", "2026-11-13T22:00", 60, null],
    ["06:00", "23:00", "2026-11-13T05:30", 60, OUT],
    ["06:00", "23:00", "2026-11-13T22:30", 60, OUT],
    ["06:00", "23:00", "2026-11-13T22:00", 120, OUT],
    ["06:00", "24:00", "2026-11-13T23:00", 60, null],
    ["06:00", "24:00", "2026-11-13T22:00", 120, null],
    ["06:00", "24:00", "2026-11-13T23:30", 60, OUT],
    ["05:30", "22:00", "2026-11-13T05:30", 60, null],
    ["05:30", "22:00", "2026-11-13T05:00", 60, OUT],
    ["00:00", "24:00", "2026-11-13T00:00", 60, null],
    ["00:00", "24:00", "2026-11-13T23:00", 120, OUT],
  ])("(%s, %s) %s + %i phút → %s", (open, close, start, minutes, code) => {
    expect(hoursCode(open, close, start, minutes)).toBe(code);
  });

  it("câu báo lỗi có giờ mở cửa thật, gạch ngang có khoảng trắng", () => {
    const [s, e] = span("2026-11-13T23:30", 60);
    expect(() => assertWithinOpeningHours(s, e, "06:00", "24:00")).toThrow(
      "Khung giờ này nằm ngoài giờ mở cửa của sân (06:00 – 24:00)",
    );
  });

  it("không phụ thuộc TZ của máy", () => {
    process.env["TZ"] = "America/New_York";
    expect(hoursCode("06:00", "23:00", "2026-11-13T06:00", 60)).toBeNull();
    expect(hoursCode("06:00", "23:00", "2026-11-13T05:30", 60)).toBe(OUT);
  });
});

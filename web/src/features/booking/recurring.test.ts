import { afterAll, describe, expect, it } from "vitest";
import { recurrenceSummary, sessionDates } from "./recurring";

// recurring TC-102 (design 4.6): tính theo lịch, không đổi theo múi giờ máy.

const ORIGINAL_TZ = process.env.TZ;

afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe.each(["UTC", "America/New_York"])("TZ=%s", (tz) => {
  it("sessionDates: qua năm mới, qua mốc Mỹ đổi giờ 14/03/2027", () => {
    process.env.TZ = tz;
    const series = sessionDates("2026-11-17", 8);
    expect(series).toHaveLength(8);
    expect(series[1]).toBe("2026-11-24");
    expect(series[7]).toBe("2027-01-05");
    expect(sessionDates("2027-03-09", 12)[11]).toBe("2027-05-25");
  });

  it("recurrenceSummary", () => {
    process.env.TZ = tz;
    expect(recurrenceSummary({ date: "2026-11-17", start: "18:00", duration: 90, weeks: 8 })).toBe(
      "Thứ Ba hằng tuần, 18:00 – 19:30, từ 17/11/2026 đến 05/01/2027 (8 buổi)",
    );
    expect(recurrenceSummary({ date: "2026-11-18", start: "23:00", duration: 60, weeks: 2 })).toBe(
      "Thứ Tư hằng tuần, 23:00 – 24:00, từ 18/11/2026 đến 25/11/2026 (2 buổi)",
    );
  });
});

import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays } from "@/features/browse/dates";
import { rangeDays } from "@/lib/validation/admin-bookings";
import { MAX_EXPORT_DAYS } from "./constants";
import { exportPeriod, todayVnFrom } from "./periods";

// excel-export TC-L24..L27 (AC-02.1, AC-02.2, AC-02.3): kỳ của hộp xuất đổi ra from–to theo lịch VN,
// cùng định nghĩa với trang tổng quan (parity với api dashboard.periods.ts).

describe("TC-L24 đổi kỳ ra ngày (hôm nay = 2026-12-05)", () => {
  const today = "2026-12-05";
  it.each([
    ["month", "2026-12-01", "2026-12-31"],
    ["prevMonth", "2026-11-01", "2026-11-30"],
    ["last7", "2026-11-29", "2026-12-05"],
    ["last30", "2026-11-06", "2026-12-05"],
  ] as const)("%s", (key, from, to) => {
    expect(exportPeriod(key, today)).toEqual({ from, to });
  });
});

describe("TC-L25 biên lịch", () => {
  it.each([
    ["2026-01-01", "month", "2026-01-01", "2026-01-31"],
    ["2026-01-01", "prevMonth", "2025-12-01", "2025-12-31"],
    ["2028-03-01", "prevMonth", "2028-02-01", "2028-02-29"],
    ["2027-03-01", "prevMonth", "2027-02-01", "2027-02-28"],
    ["2026-12-31", "month", "2026-12-01", "2026-12-31"],
    ["2026-05-31", "prevMonth", "2026-04-01", "2026-04-30"],
    ["2026-03-01", "last7", "2026-02-23", "2026-03-01"],
    ["2026-01-05", "last30", "2025-12-07", "2026-01-05"],
  ] as const)("hôm nay %s, %s", (today, key, from, to) => {
    expect(exportPeriod(key, today)).toEqual({ from, to });
  });

  it("mọi khoảng ≤ 92 ngày, mọi ngày 2026–2028", () => {
    for (let d = "2026-01-01"; d <= "2028-12-31"; d = addDays(d, 1)) {
      for (const key of ["month", "prevMonth", "last7", "last30"] as const) {
        const { from, to } = exportPeriod(key, d);
        expect(rangeDays(from, to), `${d} ${key}`).toBeLessThanOrEqual(MAX_EXPORT_DAYS);
        expect(to >= from).toBe(true);
      }
    }
  });
});

describe("TC-L27 'hôm nay' theo giờ VN", () => {
  it("ưu tiên meta.serverTime, không theo TZ của máy", () => {
    expect(todayVnFrom("2026-12-05T20:00:00Z")).toBe("2026-12-06");
    expect(todayVnFrom("2026-12-05T16:59:59Z")).toBe("2026-12-05");
    expect(todayVnFrom("2026-12-05T17:00:00Z")).toBe("2026-12-06");
  });
  it("không có serverTime (hoặc sai) thì dùng đồng hồ máy", () => {
    const now = new Date("2026-12-05T20:00:00Z");
    expect(todayVnFrom(undefined, now)).toBe("2026-12-06");
    expect(todayVnFrom("không phải ngày", now)).toBe("2026-12-06");
  });
});

// --- Parity với API (TC-L26) ---
const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const periodsPath = apiFile("modules/admin-dashboard/dashboard.periods.ts");
const apiAvailable = apiParityReady([periodsPath, apiFile("utils/time.ts")]);

type ApiPeriods = {
  revenuePeriods: (today: string) => ReadonlyArray<{
    key: string;
    from: string;
    to: string;
    prevFrom: string;
    prevTo: string;
  }>;
  occupancyRange: (today: string, range: number) => { from: string; to: string };
};
let api: ApiPeriods;

describe.skipIf(!apiAvailable)("TC-L26 parity kỳ web ↔ API (dashboard.periods.ts)", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(periodsPath).href)) as ApiPeriods;
  });

  it("tháng này, tháng trước, 7 và 30 ngày bằng đúng revenuePeriods / occupancyRange, mọi ngày 2026–2028", () => {
    for (let d = "2026-01-01"; d <= "2028-12-31"; d = addDays(d, 1)) {
      const month = api.revenuePeriods(d).find((p) => p.key === "month");
      expect(exportPeriod("month", d), d).toEqual({ from: month?.from, to: month?.to });
      expect(exportPeriod("prevMonth", d), d).toEqual({
        from: month?.prevFrom,
        to: month?.prevTo,
      });
      expect(exportPeriod("last7", d), d).toEqual(api.occupancyRange(d, 7));
      expect(exportPeriod("last30", d), d).toEqual(api.occupancyRange(d, 30));
    }
  });
});

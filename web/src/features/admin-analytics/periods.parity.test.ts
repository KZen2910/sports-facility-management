import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { apiParityReady } from "@/test/api-parity";
import { autoGroup, buckets, previousPeriod, weekdayCounts } from "./periods";
import type { AnalyticsGroup } from "./types";

// admin-analytics TC-1221 (design 4.3): nạp analytics.periods.ts của API và so với periods.ts web trên
// cùng lưới ví dụ. Máy dev thiếu api/ thì bỏ qua; CI thì báo lỗi (apiParityReady).
// LƯU Ý: giả định API export đúng tên autoGroup, buckets, previousPeriod, weekdayCounts như design 2.3.

const periodsPath = fileURLToPath(
  new URL("../../../../api/src/modules/admin-analytics/analytics.periods.ts", import.meta.url),
);
const ready = apiParityReady([
  periodsPath,
  fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url)),
]);

type ApiPeriods = {
  autoGroup: (days: number) => string;
  buckets: (from: string, to: string, group: AnalyticsGroup) => Record<string, unknown>[];
  previousPeriod: (from: string, to: string) => { from: string; to: string } | null;
  weekdayCounts: (from: string, to: string) => Map<number, number>;
};

const RANGES: [string, string][] = [
  ["2026-11-15", "2026-12-14"],
  ["2026-12-01", "2026-12-31"],
  ["2026-12-14", "2026-12-14"],
  ["2026-12-28", "2027-01-03"],
  ["2028-02-01", "2028-02-29"],
  ["2028-01-01", "2028-12-31"],
  ["2026-01-01", "2026-12-31"],
  ["2027-03-01", "2027-03-31"],
  ["2026-05-01", "2026-05-31"],
  ["2000-01-01", "2000-01-30"],
  ["2000-01-01", "2000-01-31"],
  ["2000-01-01", "2000-12-31"],
  ["2000-02-01", "2000-02-29"],
  ["2026-11-01", "2026-11-30"],
  ["2026-09-14", "2026-12-14"],
  ["2025-12-15", "2026-12-14"],
];

let api: ApiPeriods;

describe.skipIf(!ready)("TC-1221 parity kỳ web ↔ API", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(periodsPath).href)) as ApiPeriods;
  });

  it("autoGroup", () => {
    for (const days of [1, 7, 31, 32, 92, 93, 200, 366]) {
      expect(autoGroup(days)).toBe(api.autoGroup(days));
    }
  });

  it.each(RANGES)("buckets / previousPeriod / weekdayCounts %s → %s", (from, to) => {
    expect(previousPeriod(from, to)).toEqual(api.previousPeriod(from, to));
    expect([...weekdayCounts(from, to)]).toEqual([...api.weekdayCounts(from, to)]);
    for (const group of ["day", "week", "month"] as const) {
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
      if (group === "day" && days > 92) continue;
      const pick = (b: Record<string, unknown>) => ({
        key: b.key,
        from: b.from,
        to: b.to,
        partial: b.partial,
      });
      expect(buckets(from, to, group)).toEqual(api.buckets(from, to, group).map(pick));
    }
  });
});

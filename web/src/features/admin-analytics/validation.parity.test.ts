import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { apiParityReady } from "@/test/api-parity";
import { ANALYTICS_MESSAGES, validateAnalyticsRange } from "./validation";

// admin-analytics TC-1225 / TC-1255 (phần thống kê): câu lỗi khoảng ngày web = ANALYTICS_MESSAGES của API
// (analytics.schema.ts) và cùng kết quả trên một bộ ca biên của rangeQuerySchema.

const schemaPath = fileURLToPath(
  new URL("../../../../api/src/modules/admin-analytics/analytics.schema.ts", import.meta.url),
);
const ready = apiParityReady([
  schemaPath,
  fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url)),
]);

type SafeParse = (input: unknown) => {
  success: boolean;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type ApiSchema = {
  rangeQuerySchema: { safeParse: SafeParse };
  ANALYTICS_MESSAGES: Record<string, string>;
};
let api: ApiSchema;

describe("lỗi khoảng ngày (TC-1225)", () => {
  it.each([
    ["Đến trước Từ", "2026-12-10", "2026-12-01", { to: ANALYTICS_MESSAGES.toBeforeFrom }],
    ["367 ngày", "2026-01-01", "2027-01-02", { to: "Chỉ xem tối đa 366 ngày một lần" }],
    ["366 ngày hợp lệ", "2026-01-01", "2026-12-31", {}],
    [
      "năm 1999",
      "1999-12-31",
      "2026-01-01",
      { from: "Ngày không hợp lệ", to: "Chỉ xem tối đa 366 ngày một lần" },
    ],
    ["năm 2100", "2026-01-01", "2100-01-01", { to: "Ngày không hợp lệ" }],
    ["31/02", "2026-02-31", "2026-03-05", { from: "Ngày không hợp lệ" }],
    ["đang gõ (rỗng)", "", "2026-03-05", {}],
  ])("%s", (_name, from, to, expected) => {
    expect(validateAnalyticsRange(from, to)).toEqual(expected);
  });

  it("câu gợi ý nút Ngày", () => {
    expect(ANALYTICS_MESSAGES.dayTooLong).toBe(
      "Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng",
    );
  });
});

describe.skipIf(!ready)("TC-1255 parity web ↔ API (thống kê)", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as ApiSchema;
  });

  it("câu thông báo giống ANALYTICS_MESSAGES của API", () => {
    for (const key of ["toBeforeFrom", "rangeTooLong", "dayTooLong", "groupInvalid"] as const) {
      expect(ANALYTICS_MESSAGES[key]).toBe(api.ANALYTICS_MESSAGES[key]);
    }
  });

  it.each([
    ["1999", "1999-12-31", "2026-01-01"],
    ["ngược", "2026-12-10", "2026-12-01"],
    ["367", "2026-01-01", "2027-01-02"],
    ["366", "2026-01-01", "2026-12-31"],
  ])("rangeQuerySchema: %s", (_name, from, to) => {
    const result = api.rangeQuerySchema.safeParse({ from, to });
    const issues: Record<string, string> = {};
    for (const issue of result.error?.issues ?? []) {
      const field = String(issue.path[0]);
      if ((field === "from" || field === "to") && !(field in issues)) issues[field] = issue.message;
    }
    // API gom lỗi của cả cặp về một câu đầu tiên; web đặt cùng câu đó ở ô tương ứng
    const web = validateAnalyticsRange(from, to);
    expect(Object.values(web).sort()).toEqual(Object.values(issues).sort());
  });
});

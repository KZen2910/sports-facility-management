import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import { MAX_EXPORT_DAYS } from "./constants";
import { EXPORT_FORM_MESSAGES, exportFormSchema, validateExportRange } from "./validation";
import {
  EXPORT_IN_PROGRESS_MESSAGE,
  EXPORT_RATE_LIMIT_MESSAGE,
  EXPORT_TOO_LARGE_MESSAGE,
} from "./errors";
import { EXPORT_SHEET_NAMES } from "./constants";

// excel-export TC-L28, TC-L29 (AC-02.4): lỗi theo ô của khoảng ngày "Tuỳ chọn" và parity với API
// (exportQuerySchema) + các hằng số chép từ API (constants.ts, errors.ts).

describe("TC-L28 lỗi theo ô", () => {
  it.each([
    ["Đến trước Từ", "2026-11-10", "2026-11-09", { to: EXPORT_FORM_MESSAGES.toBeforeFrom }],
    ["93 ngày", "2026-11-23", "2027-02-23", { to: "Chỉ xuất tối đa 92 ngày một lần" }],
    [
      "năm 1999",
      "1999-12-31",
      "2026-11-09",
      { from: "Ngày không hợp lệ", to: "Chỉ xuất tối đa 92 ngày một lần" },
    ],
    ["năm 2100", "2026-11-09", "2100-01-01", { to: "Ngày không hợp lệ" }],
    ["ngày rỗng", "", "2026-11-09", { from: "Chọn khoảng ngày cần xuất" }],
    ["31/02", "2026-02-31", "2026-03-05", { from: "Ngày không hợp lệ" }],
    ["cả hai rỗng", "", "", { from: "Chọn khoảng ngày cần xuất", to: "Chọn khoảng ngày cần xuất" }],
  ])("%s", (_, from, to, expected) => {
    expect(validateExportRange(from, to)).toEqual(expected);
  });

  it("92 ngày vừa đủ và một ngày đều hợp lệ", () => {
    expect(validateExportRange("2026-11-23", "2027-02-22")).toEqual({});
    expect(validateExportRange("2026-11-23", "2026-11-23")).toEqual({});
  });

  it("schema chỉ kiểm khoảng ngày khi chọn Tuỳ chọn", () => {
    const base = { from: "", to: "", venueId: "" };
    expect(exportFormSchema.safeParse({ ...base, period: "month" }).success).toBe(true);
    const custom = exportFormSchema.safeParse({ ...base, period: "custom" });
    expect(custom.success).toBe(false);
    expect(exportFormSchema.safeParse({ ...base, period: "ky-la" }).success).toBe(false);
  });
});

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const schemaPath = apiFile("modules/admin-exports/exports.schema.ts");
const viewPath = apiFile("modules/admin-exports/exports.view.ts");
const apiAvailable = apiParityReady([
  schemaPath,
  viewPath,
  apiFile("generated/prisma/enums.ts"),
  fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url)),
]);

type SafeParse = (input: unknown) => {
  success: boolean;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type ApiSchema = {
  exportQuerySchema: { safeParse: SafeParse };
  MAX_EXPORT_DAYS: number;
  MAX_EXPORT_ROWS: number;
  EXPORT_MESSAGES: Record<string, string>;
};
let api: ApiSchema;
let sheetNames: readonly string[];

describe.skipIf(!apiAvailable)("TC-L29 parity web ↔ API", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as ApiSchema;
    const view = (await import(/* @vite-ignore */ pathToFileURL(viewPath).href)) as {
      SHEET_NAMES: readonly string[];
    };
    sheetNames = view.SHEET_NAMES;
  });

  const CASES: Array<[string, string, string]> = [
    ["hợp lệ", "2026-11-01", "2026-11-30"],
    ["một ngày", "2026-11-23", "2026-11-23"],
    ["92 ngày", "2026-11-23", "2027-02-22"],
    ["93 ngày", "2026-11-23", "2027-02-23"],
    ["ngược", "2026-11-10", "2026-11-09"],
    ["1999", "1999-12-31", "2026-11-09"],
    ["2000-01-01", "2000-01-01", "2000-01-31"],
    ["2099-12-31", "2099-12-01", "2099-12-31"],
    ["2100", "2026-11-09", "2100-01-01"],
    ["31/02", "2026-02-31", "2026-03-05"],
    ["từ rỗng", "", "2026-11-09"],
    ["đến rỗng", "2026-11-09", ""],
    ["cả hai rỗng", "", ""],
    ["chữ lạ", "abc", "2026-11-09"],
  ];

  it.each(CASES)("khoảng ngày: %s", (_, from, to) => {
    const result = api.exportQuerySchema.safeParse({ from, to });
    const apiIssues: Record<string, string> = {};
    for (const issue of result.error?.issues ?? []) {
      const field = String(issue.path[0]);
      if ((field === "from" || field === "to") && !(field in apiIssues)) {
        apiIssues[field] = issue.message;
      }
    }
    expect(validateExportRange(from, to)).toEqual(apiIssues);
  });

  it("hằng số: 92 ngày, tên 6 sheet, các câu thông báo chép từ API", () => {
    expect(MAX_EXPORT_DAYS).toBe(api.MAX_EXPORT_DAYS);
    expect([...EXPORT_SHEET_NAMES]).toEqual([...sheetNames]);
    expect(EXPORT_FORM_MESSAGES.rangeTooLong).toBe(api.EXPORT_MESSAGES.rangeTooLong);
    expect(EXPORT_FORM_MESSAGES.dateRequired).toBe(api.EXPORT_MESSAGES.dateRequired);
    expect(EXPORT_TOO_LARGE_MESSAGE).toBe(api.EXPORT_MESSAGES.tooLarge);
    expect(EXPORT_RATE_LIMIT_MESSAGE).toBe(api.EXPORT_MESSAGES.tooManyRequests);
    expect(EXPORT_IN_PROGRESS_MESSAGE).toBe(api.EXPORT_MESSAGES.inProgress);
    expect(api.MAX_EXPORT_ROWS).toBe(50_000);
  });
});

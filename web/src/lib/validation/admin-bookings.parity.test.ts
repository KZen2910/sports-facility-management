import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import {
  bookingFilterFormSchema,
  cancelReasonFormSchema,
  normalizeReason,
  normalizeSearch,
  reasonLength,
} from "./admin-bookings";

// admin-bookings TC-106 (bắt buộc): CÙNG bộ ca qua schema web (form bộ lọc, ô lý do) và schema API
// (adminBookingsQuerySchema, cancelBodySchema): cùng hợp lệ / lỗi, cùng câu, cùng ô; bộ đếm "n/300"
// bằng đúng độ dài API kiểm. Nạp code API trực tiếp từ api/src; thiếu api/ đã cài: máy dev bỏ qua,
// CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const schemaPath = apiFile("modules/admin-bookings/adminBookings.schema.ts");
const generatedEnums = apiFile("generated/prisma/enums.ts");
const apiZod = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([schemaPath, generatedEnums, apiZod]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type ApiSchemas = {
  adminBookingsQuerySchema: { safeParse: SafeParse };
  cancelBodySchema: { safeParse: SafeParse };
  normalizeReason: (s: string) => string;
  normalizeSearch: (s: string) => string;
};

let api: ApiSchemas;

const issuesOf = (schema: { safeParse: SafeParse }, input: unknown, fields: readonly string[]) => {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, issues: [] as string[][] };
  const issues = (result.error?.issues ?? [])
    .map((i) => [i.path.join("."), i.message])
    .filter(([path]) => fields.includes(path));
  return { ok: false, issues };
};

type FilterCase = { from?: string; to?: string; q?: string };
const FILTER_FIELDS = ["from", "to", "q"] as const;

const FILTER_CASES: Array<[string, FilterCase]> = [
  ["không lọc", {}],
  ["7 ngày", { from: "2026-11-23", to: "2026-11-29" }],
  ["một ngày", { from: "2026-11-23", to: "2026-11-23" }],
  ["ngày ngược", { from: "2026-11-29", to: "2026-11-23" }],
  ["92 ngày", { from: "2026-11-23", to: "2027-02-22" }],
  ["93 ngày", { from: "2026-11-23", to: "2027-02-23" }],
  ["ngày không có thật", { from: "2026-02-30" }],
  ["1999-12-31", { from: "1999-12-31" }],
  ["2000-01-01", { from: "2000-01-01" }],
  ["2099-12-31", { to: "2099-12-31" }],
  ["2100-01-01", { to: "2100-01-01" }],
  ["q 1 ký tự", { q: "a" }],
  ["q 2 ký tự", { q: "An" }],
  ["q 100 ký tự", { q: "ệ".repeat(100) }],
  ["q 101 ký tự", { q: "ệ".repeat(101) }],
  ["q NFD 100 ký tự", { q: "ệ".repeat(100).normalize("NFD") }],
  ["q ' a '", { q: " a " }],
  ["q '  An  '", { q: "  An  " }],
  ["q toàn khoảng trắng", { q: "    " }],
  ["q khoảng trắng giữa", { q: "a      b" }],
  ["q có emoji", { q: "🏸" }],
];

const REASON_CASES: Array<[string, string]> = [
  ["4 ký tự", "abcd"],
  ["5 ký tự", "abcde"],
  ["5 ký tự sau trim", "   abcde   "],
  ["toàn khoảng trắng", "        "],
  ["rỗng", ""],
  ["300 ký tự", "a".repeat(300)],
  ["301 ký tự", "a".repeat(301)],
  ["xuống dòng gộp", "Sân 1\n\n  hỏng   lưới"],
  ["4 chữ + xuống dòng", "ab\n\ncd"],
  ["🏸 × 150 (300 đơn vị UTF-16)", "🏸".repeat(150)],
  ["🏸 × 151", "🏸".repeat(151)],
  ["abc🏸 (.length 5)", "abc🏸"],
  ["⚽ × 300 (BMP)", "⚽".repeat(300)],
  ["NFD 300", "ệ".repeat(300).normalize("NFD")],
  ["NFD 301", "ệ".repeat(301).normalize("NFD")],
  ["NUL", "abc\u0000de"],
  ["khoảng trắng độ rộng 0", "abc​de"],
  ["điều khiển hướng chữ", "abc‮de"],
  // BUG-02, review T-3
  ["noncharacter U+FFFF", "Sân 1 \uffffhỏng"],
  ["surrogate lẻ", "abcde\ud800"],
  ["vùng dùng riêng U+E000", "abcde\ue000"],
  ["chưa gán U+0378", "abcde\u0378"],
  ["4 dấu kết hợp liên tiếp", "abcd\u0301\u0301\u0301\u0301"],
  ["3 dấu kết hợp liên tiếp", "abcdx\u0301\u0302\u0303"],
  ["abcd + 1 dấu kết hợp (hiện 4 chữ)", "abcd\u0301"],
  ["emoji biến thể U+FE0F", "Tim \u2764\ufe0f sân"],
];

describe.skipIf(!apiAvailable)("TC-106 parity validate web ↔ API", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as ApiSchemas;
  });

  it.each(FILTER_CASES)("bộ lọc: %s", (_, input) => {
    const formInput = {
      from: input.from ?? "",
      to: input.to ?? "",
      venueId: "",
      courtId: "",
      status: "",
      q: input.q ?? "",
      id: "",
    };
    expect(issuesOf(bookingFilterFormSchema, formInput, FILTER_FIELDS)).toEqual(
      issuesOf(api.adminBookingsQuerySchema, input, FILTER_FIELDS),
    );
    if (input.q !== undefined) expect(normalizeSearch(input.q)).toBe(api.normalizeSearch(input.q));
  });

  it.each(REASON_CASES)("lý do: %s", (_, reason) => {
    const web = issuesOf(cancelReasonFormSchema, { reason }, ["reason"]);
    expect(web).toEqual(issuesOf(api.cancelBodySchema, { reason }, ["reason"]));
    // Bộ đếm "n/300" = đúng độ dài API kiểm
    expect(reasonLength(reason)).toBe(api.normalizeReason(reason).length);
    expect(normalizeReason(reason)).toBe(api.normalizeReason(reason));
  });

  it("câu lỗi có đúng ở ca biên", () => {
    expect(
      issuesOf(cancelReasonFormSchema, { reason: "🏸".repeat(151) }, ["reason"]).issues,
    ).toEqual([["reason", "Lý do huỷ cần từ 5 đến 300 ký tự"]]);
    expect(issuesOf(cancelReasonFormSchema, { reason: "abc​de" }, ["reason"]).issues).toEqual([
      ["reason", "Lý do huỷ chứa ký tự không hợp lệ"],
    ]);
  });

  it.each(["", "PENDING", "CANCELLED", "abc", "pending"])("bộ lọc trạng thái %j", (status) => {
    const formInput = { from: "", to: "", venueId: "", courtId: "", status, q: "", id: "" };
    // "" trên form = không lọc = không gửi tham số
    const apiInput = status === "" ? {} : { status };
    expect(issuesOf(bookingFilterFormSchema, formInput, ["status"])).toEqual(
      issuesOf(api.adminBookingsQuerySchema, apiInput, ["status"]),
    );
  });
});

describe("bộ lọc trạng thái (form, không cần api/)", () => {
  const base = { from: "", to: "", venueId: "", courtId: "", q: "", id: "" };
  it('"" và 4 trạng thái hợp lệ; giá trị lạ → "Trạng thái không hợp lệ"', () => {
    for (const status of ["", "PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"]) {
      expect(bookingFilterFormSchema.safeParse({ ...base, status }).success).toBe(true);
    }
    expect(
      issuesOf(bookingFilterFormSchema, { ...base, status: "abc" }, ["status"]).issues,
    ).toEqual([["status", "Trạng thái không hợp lệ"]]);
  });
});

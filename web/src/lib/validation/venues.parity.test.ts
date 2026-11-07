import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  COURT_MESSAGES,
  SPORT_MESSAGES,
  VENUE_MESSAGES,
  courtFormSchema,
  courtSchema,
  listVenuesQuery,
  sportSchema,
  venueSchema,
} from "./venues";

// TC-181 (design 2.1, BR-13): chạy CÙNG bộ dữ liệu TC-010..TC-023, TC-101, TC-102, TC-132 (kèm ca
// NFD của Q-QA-07) qua schema của web và của API; so sánh hợp lệ / không hợp lệ, giá trị sau parse
// và câu thông báo từng ô. Nạp schema API trực tiếp từ api/src (không sao chép). Job CI "web" không
// cài api/node_modules nên khi thiếu thì bỏ qua; máy dev và lần chạy QA luôn chạy test này.

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/modules/${relative}`, import.meta.url));
const apiPaths = {
  venue: apiFile("venues/venue.schema.ts"),
  court: apiFile("courts/court.schema.ts"),
  sport: apiFile("sports/sport.schema.ts"),
};
const apiZodPath = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = Object.values(apiPaths).every(existsSync) && existsSync(apiZodPath);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schema = { safeParse: SafeParse };
type ApiSchemas = {
  VENUE_MESSAGES: Record<string, string>;
  COURT_MESSAGES: Record<string, string>;
  SPORT_MESSAGES: Record<string, string>;
  createVenueSchema: Schema;
  listVenuesQuery: Schema;
  courtSchema: Schema;
  sportSchema: Schema;
};

async function loadApiSchemas(): Promise<ApiSchemas> {
  const load = async (path: string): Promise<unknown> =>
    import(/* @vite-ignore */ pathToFileURL(path).href);
  const [venue, court, sport] = await Promise.all([
    load(apiPaths.venue),
    load(apiPaths.court),
    load(apiPaths.sport),
  ]);
  return { ...(venue as object), ...(court as object), ...(sport as object) } as ApiSchemas;
}

/** Kết quả rút gọn để so sánh hai bên: hợp lệ + dữ liệu, hoặc danh sách [ô, câu]. */
function outcome(schema: Schema, input: unknown) {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const issues = (result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
  return { ok: false, issues };
}

type Case = [string, Record<string, unknown>];

const venue = {
  name: "CLB Pickleball Sao Mai",
  slug: "clb-pickleball-sao-mai",
  address: "Số 2 Đường Mẫu, Quận 1",
  description: "Sân trong nhà",
  openTime: "06:00",
  closeTime: "23:00",
};
const v = (patch: Record<string, unknown>): Record<string, unknown> => ({ ...venue, ...patch });
const without = (key: keyof typeof venue): Record<string, unknown> => {
  const copy: Record<string, unknown> = { ...venue };
  delete copy[key];
  return copy;
};
const hours = (openTime: string, closeTime: string) => v({ openTime, closeTime });
const nfd = (s: string) => s.normalize("NFD");

const VENUE_CASES: Case[] = [
  ["hợp lệ", venue],
  ["body rỗng", {}],
  // TC-010
  ["TC-010 tên rỗng", v({ name: "" })],
  ["TC-010 tên toàn khoảng trắng", v({ name: "   " })],
  ["TC-010 thiếu tên", without("name")],
  ["TC-010 tên null", v({ name: null })],
  ["tên là số", v({ name: 123 })],
  // TC-011
  ["TC-011 tên 1", v({ name: "A" })],
  ["TC-011 tên 2", v({ name: "AB" })],
  ["TC-011 tên 150", v({ name: "ệ".repeat(150) })],
  ["TC-011 tên 151", v({ name: "a".repeat(151) })],
  ["TC-011 tên có khoảng trắng", v({ name: "  Sân A  " })],
  ["Q-QA-07 tên NFD 150 chữ", v({ name: nfd("ệ".repeat(150)) })],
  ["Q-QA-07 tên NFD", v({ name: nfd("Sân Ánh Dương") })],
  // TC-013
  ["TC-013 địa chỉ rỗng", v({ address: "" })],
  ["TC-013 thiếu địa chỉ", without("address")],
  ["TC-013 địa chỉ 4", v({ address: "abcd" })],
  ["TC-013 địa chỉ 5", v({ address: "abcde" })],
  ["TC-013 địa chỉ 255", v({ address: "a".repeat(255) })],
  ["TC-013 địa chỉ 256", v({ address: "a".repeat(256) })],
  ["Q-QA-07 địa chỉ NFD", v({ address: nfd("Đường Lê Lợi, Quận 1") })],
  // TC-014
  ["TC-014 thiếu mô tả", without("description")],
  ["TC-014 mô tả null", v({ description: null })],
  ["TC-014 mô tả rỗng", v({ description: "" })],
  ["TC-014 mô tả khoảng trắng", v({ description: "   " })],
  ["TC-014 mô tả 2000", v({ description: "a".repeat(2000) })],
  ["TC-014 mô tả 2001", v({ description: "a".repeat(2001) })],
  ["mô tả là số", v({ description: 5 })],
  ["Q-QA-03 mô tả có HTML", v({ description: "<script>alert(1)</script>" })],
  ["Q-QA-07 mô tả NFD", v({ description: nfd("Có chỗ để xe") })],
  // TC-015, TC-016, TC-017
  ...["san-abc", "abc", "a".repeat(100), "123", "san-1-2"].map((slug): Case => [
    `TC-015 slug ${slug.slice(0, 20)}`,
    v({ slug }),
  ]),
  ...[
    "ab",
    "a".repeat(101),
    "sân-abc",
    "san abc",
    "san_abc",
    "san@abc",
    "-san",
    "san-",
    "san--abc",
    "san/abc",
  ].map((slug): Case => [`TC-016 slug ${slug.slice(0, 20)}`, v({ slug })]),
  ["TC-017 slug rỗng", v({ slug: "" })],
  ["TC-017 thiếu slug", without("slug")],
  ["TC-017 slug hoa + khoảng trắng", v({ slug: "  San-ABC  " })],
  ["slug là số", v({ slug: 123 })],
  // TC-018, TC-019
  ...["00:00", "06:00", "06:30", "23:00"].map((openTime): Case => [
    `TC-018 giờ mở ${openTime}`,
    hours(openTime, "24:00"),
  ]),
  ...[
    "6:00",
    "06:15",
    "06:45",
    "06:59",
    "23:30",
    "24:00",
    "25:00",
    "ab:cd",
    "06:00:00",
    " 06:00",
    600,
  ].map((openTime): Case => [`TC-019 giờ mở ${String(openTime)}`, v({ openTime })]),
  // TC-020, TC-021
  ...["01:00", "23:30", "24:00"].map((closeTime): Case => [
    `TC-020 giờ đóng ${closeTime}`,
    hours("00:00", closeTime),
  ]),
  ...["24:30", "24:01", "00:00", "00:30", "23:15", "25:00"].map((closeTime): Case => [
    `TC-021 giờ đóng ${closeTime}`,
    hours("00:00", closeTime),
  ]),
  // TC-022, TC-023
  ["TC-022 10:00/10:00", hours("10:00", "10:00")],
  ["TC-022 10:00/09:00", hours("10:00", "09:00")],
  ["TC-022 22:00/06:00", hours("22:00", "06:00")],
  ["TC-023 10:00/10:30", hours("10:00", "10:30")],
  ["TC-023 23:00/23:30", hours("23:00", "23:30")],
  ["TC-023 10:00/11:00", hours("10:00", "11:00")],
  ["TC-023 23:00/24:00", hours("23:00", "24:00")],
  ["TC-023 00:00/24:00", hours("00:00", "24:00")],
  ["thiếu cả hai giờ", { ...without("openTime"), closeTime: undefined }],
  ["trường lạ bị bỏ", v({ isActive: false, id: 9 })],
];

const COURT_CASES: Case[] = [
  ["hợp lệ", { name: "Sân 1", sportId: 2 }],
  // TC-101
  ["TC-101 tên rỗng", { name: "", sportId: 2 }],
  ["TC-101 tên khoảng trắng", { name: "   ", sportId: 2 }],
  ["TC-101 thiếu tên", { sportId: 2 }],
  ["TC-101 tên 1", { name: "1", sportId: 2 }],
  ["TC-101 tên 50", { name: "ệ".repeat(50), sportId: 2 }],
  ["TC-101 tên 51", { name: "a".repeat(51), sportId: 2 }],
  ["Q-QA-07 tên NFD 50 chữ", { name: nfd("ệ".repeat(50)), sportId: 2 }],
  // TC-102
  ["TC-102 thiếu môn", { name: "Sân 1" }],
  ["TC-102 môn null", { name: "Sân 1", sportId: null }],
  ["TC-102 môn 0", { name: "Sân 1", sportId: 0 }],
  ["TC-102 môn -1", { name: "Sân 1", sportId: -1 }],
  ["TC-102 môn 1.5", { name: "Sân 1", sportId: 1.5 }],
  ["TC-102 môn chuỗi", { name: "Sân 1", sportId: "2" }],
  ["môn quá lớn", { name: "Sân 1", sportId: 2_147_483_648 }],
  ["trường lạ bị bỏ", { name: "Sân 1", sportId: 2, venueId: 9, isActive: false }],
];

const SPORT_CASES: Case[] = [
  ["hợp lệ", { name: "Tennis" }],
  // TC-132
  ["TC-132 rỗng", { name: "" }],
  ["TC-132 khoảng trắng", { name: "   " }],
  ["TC-132 thiếu", {}],
  ["TC-132 1 ký tự", { name: "A" }],
  ["TC-132 2 ký tự", { name: "AB" }],
  ["TC-132 50", { name: "ệ".repeat(50) }],
  ["TC-132 51", { name: "a".repeat(51) }],
  ["AC-06.3 có khoảng trắng", { name: " Pickleball " }],
  ["Q-QA-07 NFD", { name: nfd("Cầu lông") }],
];

const QUERY_CASES: Case[] = [
  ["TC-063 rỗng", {}],
  ["đủ tham số", { q: " sao ", status: "inactive", page: "2", pageSize: "10" }],
  ["q rỗng", { q: "" }],
  ["q 101", { q: "a".repeat(101) }],
  ["status sai", { status: "deleted" }],
  ["page 0", { page: "0" }],
  ["page chữ", { page: "abc" }],
  ["pageSize 51", { pageSize: "51" }],
];

describe.skipIf(!apiAvailable)("TC-181: schema web và API cho cùng kết quả (BR-13)", () => {
  it("cùng bộ câu thông báo", async () => {
    const api = await loadApiSchemas();
    expect(VENUE_MESSAGES).toEqual(api.VENUE_MESSAGES);
    expect(COURT_MESSAGES).toEqual(api.COURT_MESSAGES);
    expect(SPORT_MESSAGES).toEqual(api.SPORT_MESSAGES);
  });

  it.each(VENUE_CASES)("cụm sân – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(venueSchema, input)).toEqual(outcome(api.createVenueSchema, input));
  });

  it.each(COURT_CASES)("sân con – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(courtSchema, input)).toEqual(outcome(api.courtSchema, input));
  });

  it.each(SPORT_CASES)("môn – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(sportSchema, input)).toEqual(outcome(api.sportSchema, input));
  });

  it.each(QUERY_CASES)("bộ lọc danh sách – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(listVenuesQuery, input)).toEqual(outcome(api.listVenuesQuery, input));
  });
});

describe("courtFormSchema (ô chọn môn trả chuỗi)", () => {
  it("chưa chọn môn → câu 'Vui lòng chọn môn'", () => {
    const result = courtFormSchema.safeParse({ name: "Sân 1", sportId: "" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ["sportId"],
      message: COURT_MESSAGES.sportRequired,
    });
  });

  it("chuỗi số → số, cho cùng dữ liệu với courtSchema", () => {
    expect(courtFormSchema.parse({ name: " Sân 2 ", sportId: "3" })).toEqual(
      courtSchema.parse({ name: "Sân 2", sportId: 3 }),
    );
  });
});

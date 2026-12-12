import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { describe, expect, it } from "vitest";
import {
  COMMON_MESSAGES,
  COURT_MESSAGES,
  SPORT_MESSAGES,
  VENUE_IMAGE_MESSAGES,
  VENUE_MESSAGES,
  courtFormSchema,
  courtSchema,
  MAX_INT_ID,
  MAX_PAGE,
  listVenuesQuery,
  sportSchema,
  venueSchema,
} from "./venues";

// TC-181 (design 2.1, BR-13): chạy CÙNG bộ dữ liệu TC-010..TC-023, TC-101, TC-102, TC-132 (kèm ca
// NFD của Q-QA-07) qua schema của web và của API; so sánh hợp lệ / không hợp lệ, giá trị sau parse
// và câu thông báo từng ô. Nạp schema API trực tiếp từ api/src (không sao chép). Thiếu api/ đã cài:
// máy dev bỏ qua, CI báo lỗi (apiParityReady; job CI "web" cài api trước khi test).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const apiPaths = {
  common: apiFile("lib/commonSchemas.ts"),
  venue: apiFile("modules/venues/venue.schema.ts"),
  court: apiFile("modules/courts/court.schema.ts"),
  sport: apiFile("modules/sports/sport.schema.ts"),
  images: apiFile("lib/venueImages.ts"),
};
const apiZodPath = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([...Object.values(apiPaths), apiZodPath]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schema = { safeParse: SafeParse };
type ApiSchemas = {
  COMMON_MESSAGES: Record<string, string>;
  MAX_INT_ID: number;
  MAX_PAGE: number;
  VENUE_MESSAGES: Record<string, string>;
  VENUE_IMAGE_MESSAGES: Record<string, string>;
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
  const modules = await Promise.all(Object.values(apiPaths).map(load));
  return Object.assign({}, ...(modules as object[])) as ApiSchemas;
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
  // Ảnh cụm sân (ui-polish design-api)
  [
    "ảnh: bìa + 4 ảnh",
    v({
      coverImage: "football-1",
      gallery: ["football-2", "football-3", "badminton-1", "pickleball-5"],
    }),
  ],
  ["ảnh: bìa null, bộ ảnh rỗng", v({ coverImage: null, gallery: [] })],
  ["ảnh: chỉ bìa", v({ coverImage: "badminton-3" })],
  ["ảnh: chỉ bộ ảnh", v({ gallery: ["pickleball-1"] })],
  ["ảnh: bìa lạ", v({ coverImage: "football-9" })],
  ["ảnh: bìa là số", v({ coverImage: 1 })],
  ["ảnh: bìa rỗng", v({ coverImage: "" })],
  ["ảnh: bộ ảnh là chuỗi", v({ gallery: "football-1" })],
  ["ảnh: bộ ảnh null", v({ gallery: null })],
  ["ảnh: bộ ảnh có key lạ", v({ gallery: ["football-1", "x"] })],
  [
    "ảnh: bộ ảnh 5",
    v({ gallery: ["football-1", "football-2", "football-3", "football-4", "football-5"] }),
  ],
  ["ảnh: bộ ảnh trùng", v({ gallery: ["football-1", "football-1"] })],
  ["ảnh: bộ ảnh chứa bìa", v({ coverImage: "football-1", gallery: ["football-2", "football-1"] })],
  ["ảnh: bìa null + bộ ảnh bất kỳ", v({ coverImage: null, gallery: ["football-1"] })],
  // media-upload (TC-774): ảnh tải lên { mediaId, alt }
  ["ảnh tải lên: bìa", v({ coverImage: { mediaId: 7 } })],
  ["ảnh tải lên: bìa có alt", v({ coverImage: { mediaId: 7, alt: "Cổng chính" } })],
  ["ảnh tải lên: alt null / rỗng / khoảng trắng", v({ coverImage: { mediaId: 7, alt: "   " } })],
  ["ảnh tải lên: alt null", v({ gallery: [{ mediaId: 3, alt: null }] })],
  ["ảnh tải lên: alt 150 ký tự", v({ coverImage: { mediaId: 7, alt: "a".repeat(150) } })],
  ["ảnh tải lên: alt 151 ký tự", v({ coverImage: { mediaId: 7, alt: "a".repeat(151) } })],
  [
    "ảnh tải lên: alt NFD dài 150 ký tự NFC",
    v({ coverImage: { mediaId: 7, alt: "ệ".normalize("NFD").repeat(150) } }),
  ],
  ["ảnh tải lên: alt là số", v({ coverImage: { mediaId: 7, alt: 5 } })],
  ["ảnh tải lên: có url", v({ coverImage: { mediaId: 7, url: "https://evil.example/x.jpg" } })],
  ["ảnh tải lên: mediaId 0", v({ coverImage: { mediaId: 0 } })],
  ["ảnh tải lên: mediaId âm", v({ gallery: [{ mediaId: -1 }] })],
  ["ảnh tải lên: mediaId lẻ", v({ gallery: [{ mediaId: 1.5 }] })],
  ["ảnh tải lên: mediaId là chuỗi", v({ gallery: [{ mediaId: "7" }] })],
  ["ảnh tải lên: object không mediaId", v({ gallery: [{ alt: "x" }] })],
  [
    "ảnh tải lên: trộn hai nguồn đúng thứ tự",
    v({
      coverImage: "football-1",
      gallery: [{ mediaId: 2, alt: "A" }, "football-3", { mediaId: 4 }],
    }),
  ],
  [
    "ảnh tải lên: bộ ảnh 5",
    v({ gallery: [{ mediaId: 1 }, { mediaId: 2 }, { mediaId: 3 }, "football-1", "football-2"] }),
  ],
  ["ảnh tải lên: bộ ảnh trùng mediaId", v({ gallery: [{ mediaId: 1 }, { mediaId: 1, alt: "x" }] })],
  [
    "ảnh tải lên: bìa nằm trong bộ ảnh",
    v({ coverImage: { mediaId: 1 }, gallery: [{ mediaId: 1 }] }),
  ],
  [
    "ảnh tải lên: bìa tải lên, bộ ảnh mẫu",
    v({ coverImage: { mediaId: 1 }, gallery: ["football-1"] }),
  ],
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
  ["page 10000", { page: "10000" }],
  ["page 10001", { page: "10001" }],
  ["q NFD", { q: nfd(" Sân Ánh Dương ") }],
  ["q NFD 100 chữ", { q: nfd("ệ".repeat(100)) }],
  ["q 100 chữ + khoảng trắng", { q: `  ${"a".repeat(100)}  ` }],
  ["pageSize 51", { pageSize: "51" }],
];

// Tên / địa chỉ lỗi cùng lúc với giờ đóng không sau giờ mở (TC-210)
const HOURS_WITH_OTHER_ERRORS: Case[] = [
  ["tên rỗng + 10:00/09:00", { ...hours("10:00", "09:00"), name: "" }],
  ["địa chỉ ngắn + 10:00/10:00", { ...hours("10:00", "10:00"), address: "ab" }],
  ["slug sai + 23:00/23:30", { ...hours("23:00", "23:30"), slug: "a" }],
  ["mô tả dài + 22:00/06:00", { ...hours("22:00", "06:00"), description: "a".repeat(2001) }],
];

describe.skipIf(!apiAvailable)("TC-181: schema web và API cho cùng kết quả (BR-13)", () => {
  it("cùng bộ câu thông báo", async () => {
    const api = await loadApiSchemas();
    expect(VENUE_MESSAGES).toEqual(api.VENUE_MESSAGES);
    expect(COURT_MESSAGES).toEqual(api.COURT_MESSAGES);
    expect(SPORT_MESSAGES).toEqual(api.SPORT_MESSAGES);
    expect(VENUE_IMAGE_MESSAGES).toEqual(api.VENUE_IMAGE_MESSAGES);
    expect(COMMON_MESSAGES).toEqual(api.COMMON_MESSAGES);
    expect(MAX_INT_ID).toBe(api.MAX_INT_ID);
    expect(MAX_PAGE).toBe(api.MAX_PAGE);
  });

  // BUG-01: khi ô khác lỗi "bắt buộc" (abort), API bỏ qua kiểm tra giờ còn web vẫn báo. Hai bên cùng
  // không hợp lệ, mọi lỗi API trả về web đều có, web chỉ có thể thêm đúng một lỗi của ô giờ đóng.
  it.each(HOURS_WITH_OTHER_ERRORS)("cụm sân (BUG-01) – %s", async (_, input) => {
    const api = await loadApiSchemas();
    const web = outcome(venueSchema, input);
    const fromApi = outcome(api.createVenueSchema, input);
    expect(web.ok).toBe(false);
    expect(fromApi.ok).toBe(false);
    expect(web.issues).toEqual(expect.arrayContaining(fromApi.issues ?? []));
    const extra = (web.issues ?? []).filter(
      (issue) => !(fromApi.issues ?? []).some((i) => i.join() === issue.join()),
    );
    expect(extra.every(([path]) => path === "closeTime")).toBe(true);
    expect(web.issues?.filter(([path]) => path === "closeTime")).toHaveLength(1);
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

// BUG-01 (TC-210): lỗi giờ đóng hiện cùng lúc với lỗi tên / địa chỉ
describe("venueSchema báo lỗi giờ cả khi ô khác đang lỗi", () => {
  const issues = (input: Record<string, unknown>) =>
    (venueSchema.safeParse(input).error?.issues ?? []).map((i) => [i.path.join("."), i.message]);

  it("tên + địa chỉ trống, giờ đóng trước giờ mở → đủ 3 lỗi", () => {
    expect(issues({ ...hours("10:00", "09:00"), name: "", address: "" })).toEqual([
      ["name", VENUE_MESSAGES.nameRequired],
      ["address", VENUE_MESSAGES.addressRequired],
      ["closeTime", VENUE_MESSAGES.closeNotAfterOpen],
    ]);
  });

  it("tên lỗi, khung dưới 1 giờ → có lỗi khung tối thiểu", () => {
    expect(issues({ ...hours("10:00", "10:30"), name: "A" })).toContainEqual([
      "closeTime",
      VENUE_MESSAGES.minOpenDuration,
    ]);
  });

  it("giờ sai định dạng → chỉ báo lỗi định dạng, không thêm lỗi so sánh", () => {
    expect(issues({ ...hours("06:15", "05:00"), name: "" })).toEqual([
      ["name", VENUE_MESSAGES.nameRequired],
      ["openTime", VENUE_MESSAGES.openTimeInvalid],
    ]);
  });

  it("mô tả rỗng / tên có khoảng trắng + giờ đóng trước giờ mở → báo lỗi giờ, không ném lỗi Zod", () => {
    // Trước ui-polish 1b: "Unmergable intersection" vì mô tả "" (thô) khác null (đã chuẩn hoá)
    expect(issues({ ...hours("10:00", "09:00"), description: "", name: " Sân A " })).toEqual([
      ["closeTime", VENUE_MESSAGES.closeNotAfterOpen],
    ]);
  });

  it("giờ đúng thì không thêm lỗi giờ khi tên lỗi", () => {
    expect(issues({ ...venue, name: "" })).toEqual([["name", VENUE_MESSAGES.nameRequired]]);
  });

  it("dữ liệu không phải object → chỉ một lỗi kiểu, không lỗi giờ", () => {
    expect(venueSchema.safeParse(null).error?.issues).toHaveLength(1);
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

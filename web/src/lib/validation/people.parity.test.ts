import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ACCOUNT_STATUSES,
  CUSTOMER_SORTS,
  MAX_VENUE_IDS,
  PEOPLE_MESSAGES,
  createStaffFormSchema,
  deactivateCustomerFormSchema,
  peopleSearchFormSchema,
} from "./people";

// people TC-132 (bắt buộc): CÙNG bộ ca qua schema web và schema API (people.schema.ts): cùng hợp lệ
// / không, cùng câu, cùng ô. Nạp code API trực tiếp từ api/src; thiếu api/ đã cài: máy dev bỏ qua,
// CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const schemaPath = apiFile("modules/people/people.schema.ts");
const generatedEnums = apiFile("generated/prisma/enums.ts");
const apiZod = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([schemaPath, generatedEnums, apiZod]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schema = { safeParse: SafeParse };
type ApiSchemas = {
  PEOPLE_MESSAGES: Record<string, string>;
  MAX_VENUE_IDS: number;
  ACCOUNT_STATUSES: readonly string[];
  CUSTOMER_SORTS: readonly string[];
  staffListQuerySchema: Schema;
  customerListQuerySchema: Schema;
  createStaffBodySchema: Schema;
  assignVenuesBodySchema: Schema;
  customerStatusBodySchema: Schema;
};

let api: ApiSchemas;

const outcome = (schema: Schema, input: unknown, fields?: readonly string[]) => {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data, issues: [] as string[][] };
  const issues = (result.error?.issues ?? [])
    .map((i) => [i.path.join("."), i.message])
    .filter(([path]) => fields === undefined || fields.includes(path.split(".")[0]));
  return { ok: false, data: undefined, issues };
};

const STAFF_FIELDS = ["name", "email", "phone", "venueIds"] as const;

type StaffCase = { name?: string; email?: string; phone?: string; venueIds?: number[] };
const VALID_STAFF = { name: "Trần Bình", email: "binh@gmail.com", phone: "", venueIds: [] };

const STAFF_CASES: Array<[string, StaffCase]> = [
  ["hợp lệ tối thiểu", {}],
  ["email hoa + khoảng trắng", { email: "  Binh@Gmail.COM " }],
  ["SĐT có dấu cách", { phone: "0912 345 678" }],
  ["SĐT +84", { phone: "+84912345678" }],
  ["SĐT sai", { phone: "12345" }],
  ["họ tên rỗng", { name: "" }],
  ["họ tên 1 ký tự", { name: "A" }],
  ["họ tên 101 ký tự", { name: "a".repeat(101) }],
  ["họ tên toàn khoảng trắng", { name: "   " }],
  ["họ tên có ký tự vô hình", { name: "An​Bình" }],
  ["email rỗng", { email: "" }],
  ["email sai", { email: "binh@" }],
  ["cụm 1 mã", { venueIds: [2] }],
  ["cụm trùng", { venueIds: [2, 2] }],
  ["cụm 50 mã", { venueIds: Array.from({ length: 50 }, (_, i) => i + 1) }],
  ["cụm 51 mã", { venueIds: Array.from({ length: 51 }, (_, i) => i + 1) }],
  ["cụm mã 0", { venueIds: [0] }],
  ["cụm mã vượt INT", { venueIds: [2_147_483_648] }],
  ["cụm mã lẻ", { venueIds: [1.5] }],
];

const Q_CASES: Array<[string, string]> = [
  ["1 ký tự", "a"],
  ["2 ký tự", "an"],
  ["100 ký tự", "ệ".repeat(100)],
  ["101 ký tự", "ệ".repeat(101)],
  ["NFD 100", "ệ".repeat(100).normalize("NFD")],
  ["' a '", " a "],
  ["'  An  '", "  An  "],
  ["toàn khoảng trắng", "    "],
  ["SĐT", "0912 345"],
  ["emoji", "🏸"],
];

const REASON_CASES: Array<[string, string]> = [
  ["rỗng", ""],
  ["4 ký tự", "abcd"],
  ["5 ký tự", "abcde"],
  ["5 ký tự sau trim", "   abcde   "],
  ["toàn khoảng trắng", "        "],
  ["300 ký tự", "a".repeat(300)],
  ["301 ký tự", "a".repeat(301)],
  ["xuống dòng gộp", "Khách giữ\n\n  sân   hàng loạt"],
  ["🏸 × 150", "🏸".repeat(150)],
  ["🏸 × 151", "🏸".repeat(151)],
  ["NFD 300", "ệ".repeat(300).normalize("NFD")],
  ["NFD 301", "ệ".repeat(301).normalize("NFD")],
  ["NUL", "abc\u0000de"],
  ["khoảng trắng độ rộng 0", "abc​de"],
  ["điều khiển hướng chữ", "abc‮de"],
  ["4 dấu kết hợp", "abcd́́́́"],
  ["abcd + 1 dấu kết hợp", "abcd́"],
];

describe.skipIf(!apiAvailable)("people TC-132 parity validate web ↔ API", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as ApiSchemas;
  });

  it("cùng bảng câu thông báo, giới hạn, trạng thái, kiểu sắp", () => {
    expect(PEOPLE_MESSAGES).toEqual(api.PEOPLE_MESSAGES);
    expect(MAX_VENUE_IDS).toBe(api.MAX_VENUE_IDS);
    expect([...ACCOUNT_STATUSES]).toEqual([...api.ACCOUNT_STATUSES]);
    expect([...CUSTOMER_SORTS]).toEqual([...api.CUSTOMER_SORTS]);
  });

  it.each(STAFF_CASES)("thêm nhân viên: %s", (_, patch) => {
    const form = { ...VALID_STAFF, ...patch };
    // Ô SĐT để trống trên form = không gửi trường phone
    const body: Record<string, unknown> = { ...form };
    if (form.phone === "") delete body.phone;
    const web = outcome(createStaffFormSchema, form, STAFF_FIELDS);
    const apiResult = outcome(api.createStaffBodySchema, body, STAFF_FIELDS);
    expect(web.ok).toBe(apiResult.ok);
    expect(web.issues).toEqual(apiResult.issues);
    if (web.ok) expect(web.data).toEqual(apiResult.data);
  });

  it.each([
    ["rỗng (gỡ hết)", []],
    ["trùng", [3, 3]],
    ["51 mã", Array.from({ length: 51 }, (_, i) => i + 1)],
  ])("gán cụm: %s", (_, venueIds) => {
    const web = outcome(createStaffFormSchema, { ...VALID_STAFF, venueIds }, ["venueIds"]);
    expect(web.issues).toEqual(outcome(api.assignVenuesBodySchema, { venueIds }).issues);
  });

  it.each(Q_CASES)("ô tìm: %s", (_, q) => {
    const web = outcome(peopleSearchFormSchema, { q }, ["q"]);
    expect(web.issues).toEqual(outcome(api.staffListQuerySchema, { q }, ["q"]).issues);
    expect(web.issues).toEqual(outcome(api.customerListQuerySchema, { q }, ["q"]).issues);
  });

  it.each(REASON_CASES)("lý do huỷ khi chọn huỷ đơn: %s", (_, reason) => {
    const web = outcome(deactivateCustomerFormSchema, { cancelUpcoming: true, reason }, ["reason"]);
    const body = { isActive: false, cancelUpcoming: true, reason };
    const apiResult = outcome(api.customerStatusBodySchema, body, ["reason"]);
    expect(web.issues).toEqual(apiResult.issues);
    // Body web gửi đi được API nhận nguyên vẹn (lý do đã chuẩn hoá như API lưu)
    if (web.ok)
      expect(api.customerStatusBodySchema.safeParse(web.data).data).toEqual(apiResult.data);
  });

  it("không chọn huỷ: body không có reason dù đã gõ lý do (Q-QA-03), API nhận", () => {
    const web = deactivateCustomerFormSchema.parse({ cancelUpcoming: false, reason: "ab" });
    expect(web).toEqual({ isActive: false });
    expect(api.customerStatusBodySchema.safeParse(web).success).toBe(true);
  });

  it.each(["", "ACTIVE", "INACTIVE", "abc", "active"])("bộ lọc trạng thái %j", (status) => {
    const input = status === "" ? {} : { status };
    const ok = status === "" || (ACCOUNT_STATUSES as readonly string[]).includes(status);
    expect(outcome(api.staffListQuerySchema, input, ["status"]).ok).toBe(ok);
  });
});

describe("schema web (không cần api/)", () => {
  it("ô tìm: 1 ký tự / toàn khoảng trắng → 'Nhập ít nhất 2 ký tự'; rỗng hợp lệ", () => {
    expect(peopleSearchFormSchema.safeParse({ q: "" }).success).toBe(true);
    for (const q of ["a", "   "]) {
      expect(outcome(peopleSearchFormSchema, { q }).issues).toEqual([
        ["q", "Nhập ít nhất 2 ký tự"],
      ]);
    }
  });

  it("thêm nhân viên: chuẩn hoá email, SĐT; trùng cụm báo câu riêng", () => {
    expect(
      createStaffFormSchema.parse({
        name: " Trần Bình ",
        email: " Binh@Gmail.com ",
        phone: "0912 345 678",
        venueIds: [2],
      }),
    ).toEqual({ name: "Trần Bình", email: "binh@gmail.com", phone: "0912345678", venueIds: [2] });
    expect(outcome(createStaffFormSchema, { ...VALID_STAFF, venueIds: [2, 2] }).issues).toEqual([
      ["venueIds", "Danh sách cụm sân bị trùng"],
    ]);
  });

  it("ngừng khách: chọn huỷ + lý do 4 ký tự → lỗi ở ô lý do; hợp lệ → body chuẩn hoá", () => {
    expect(
      outcome(deactivateCustomerFormSchema, { cancelUpcoming: true, reason: "abcd" }).issues,
    ).toEqual([["reason", "Lý do huỷ cần từ 5 đến 300 ký tự"]]);
    expect(
      deactivateCustomerFormSchema.parse({ cancelUpcoming: true, reason: "  Giữ   sân ảo " }),
    ).toEqual({ isActive: false, cancelUpcoming: true, reason: "Giữ sân ảo" });
  });
});

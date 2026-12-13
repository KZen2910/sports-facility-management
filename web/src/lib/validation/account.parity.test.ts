import { fileURLToPath, pathToFileURL } from "node:url";
import { addDays, vnToday } from "@/features/browse/dates";
import { apiParityReady } from "@/test/api-parity";
import { describe, expect, it } from "vitest";
import { ACCOUNT_MESSAGES, changePasswordFormSchema, profileFormSchema } from "./account";

// my-account TC-114 (bắt buộc): CÙNG bộ ca qua schema form của web và schema của API
// (updateProfileSchema, changePasswordSchema): cùng hợp lệ / lỗi, cùng giá trị sau parse, cùng câu,
// cùng ô. Nạp schema API trực tiếp từ api/src (không sao chép); thiếu api/ đã cài → máy dev bỏ qua,
// CI báo lỗi (apiParityReady).

const apiSchemaPath = fileURLToPath(
  new URL("../../../../api/src/modules/me/me.schema.ts", import.meta.url),
);
const apiZodPath = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([apiSchemaPath, apiZodPath]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schemas = {
  ME_MESSAGES: Record<string, string>;
  updateProfileSchema: { safeParse: SafeParse };
  changePasswordSchema: { safeParse: SafeParse };
};

async function loadApiSchemas(): Promise<Schemas> {
  const mod: unknown = await import(/* @vite-ignore */ pathToFileURL(apiSchemaPath).href);
  return mod as Schemas;
}

function outcome(schema: { safeParse: SafeParse }, input: unknown) {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const issues = (result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
  return { ok: false, issues };
}

const profile = { name: "Nguyễn Văn Bình", phone: "0912345678" };

const PROFILE_CASES: Array<[string, Record<string, unknown>]> = [
  ["hợp lệ", profile],
  ["họ tên 1 ký tự", { ...profile, name: "A" }],
  ["họ tên 2 ký tự", { ...profile, name: "An" }],
  ["họ tên 100 ký tự", { ...profile, name: "ệ".repeat(100) }],
  ["họ tên 101 ký tự", { ...profile, name: "ệ".repeat(101) }],
  ["họ tên NFD 100 ký tự", { ...profile, name: "ệ".repeat(100).normalize("NFD") }],
  ["họ tên NFD", { ...profile, name: "Nguyễn Văn Bình".normalize("NFD") }],
  // review L3: ký tự điều khiển / định dạng vô hình (mã thoát, file test không chứa ký tự vô hình)
  ["họ tên có U+202E", { ...profile, name: "Bình‮nib" }],
  ["họ tên có U+200B", { ...profile, name: "Bì​nh" }],
  ["họ tên có xuống dòng", { ...profile, name: "Bình\nAn" }],
  ["họ tên có NUL", { ...profile, name: "An\u0000h" }],
  ["họ tên 101 ký tự có U+200B", { ...profile, name: `${"a".repeat(100)}​` }],
  ["họ tên chỉ khoảng trắng", { ...profile, name: "    " }],
  ["họ tên rỗng", { ...profile, name: "" }],
  ["thiếu họ tên", { phone: "0912345678" }],
  ["SĐT +84 912 345 678", { ...profile, phone: "+84 912 345 678" }],
  ["SĐT 091234567 (9 số)", { ...profile, phone: "091234567" }],
  ["SĐT abc", { ...profile, phone: "abc" }],
  ["SĐT rỗng", { ...profile, phone: "" }],
  ["SĐT null", { ...profile, phone: null }],
  ["thiếu SĐT", { name: profile.name }],
  ["trường lạ bị bỏ", { ...profile, email: "x@test.local", role: "ADMIN", tokenVersion: 9 }],
];

// account-tabs TC (V): ngày sinh / giới tính cùng kết quả với API (tuổi tính theo ngày VN hôm nay)
const todayVn = vnToday(new Date());
const yearsAgo = (years: number, dayShift = 0) => {
  const [y, m, d] = todayVn.split("-").map(Number) as [number, number, number];
  return addDays(
    `${String(y - years).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    dayShift,
  );
};
const dateOf = (birthDate: unknown) => ({ ...profile, birthDate });

const PROFILE_FIELD_CASES: Array<[string, Record<string, unknown>]> = [
  ["ngày sinh hợp lệ", dateOf("2000-02-29")],
  ["ngày sinh 31/02", dateOf("2000-02-31")],
  ["ngày sinh sai dạng d/m", dateOf("2000-2-9")],
  ["ngày sinh tương lai", dateOf("2999-01-01")],
  ["ngày sinh năm 1800 (tuổi > 100)", dateOf("1800-01-01")],
  ["ngày sinh null", dateOf(null)],
  ["ngày sinh rỗng", dateOf("")],
  ["ngày sinh là số", dateOf(20000101)],
  ["đúng 10 tuổi hôm nay", dateOf(yearsAgo(10))],
  ["10 tuổi vào ngày mai (9 tuổi)", dateOf(yearsAgo(10, 1))],
  ["đúng 100 tuổi hôm nay", dateOf(yearsAgo(100))],
  ["100 tuổi + 1 ngày (101 tuổi)", dateOf(yearsAgo(100, -1))],
  ["giới tính MALE", { ...profile, gender: "MALE" }],
  ["giới tính UNDISCLOSED", { ...profile, gender: "UNDISCLOSED" }],
  ["giới tính ngoài enum", { ...profile, gender: "ROBOT" }],
  ["giới tính chữ thường", { ...profile, gender: "male" }],
  ["giới tính null", { ...profile, gender: null }],
  ["giới tính rỗng", { ...profile, gender: "" }],
];

const pw = {
  currentPassword: "Demo@12345",
  newPassword: "Matkhau2026",
  confirmPassword: "Matkhau2026",
};
const withNew = (newPassword: string) => ({ ...pw, newPassword, confirmPassword: newPassword });

const PASSWORD_CASES: Array<[string, Record<string, unknown>]> = [
  ["hợp lệ", pw],
  ["mật khẩu mới thiếu số", withNew("abcdefgh")],
  ["mật khẩu mới 7 ký tự", withNew("abcd123")],
  ["mật khẩu mới 8 ký tự", withNew("abcd1234")],
  ["mật khẩu mới 64 ký tự", withNew("a1".repeat(32))],
  ["mật khẩu mới 65 ký tự", withNew(`${"a1".repeat(32)}a`)],
  ["mới trùng hiện tại", withNew("Demo@12345")],
  ["mới khác hiện tại chỉ hoa thường", withNew("demo@12345")],
  ["nhập lại lệch", { ...pw, confirmPassword: "Matkhau2027" }],
  ["thiếu mật khẩu hiện tại", { newPassword: pw.newPassword, confirmPassword: pw.newPassword }],
  ["mật khẩu hiện tại rỗng", { ...pw, currentPassword: "" }],
  ["mật khẩu hiện tại 65 ký tự", { ...pw, currentPassword: "a".repeat(65) }],
  ["mật khẩu mới rỗng", { ...pw, newPassword: "" }],
  ["nhập lại rỗng", { ...pw, confirmPassword: "" }],
  ["bỏ trống cả 3 ô", { currentPassword: "", newPassword: "", confirmPassword: "" }],
];

describe.skipIf(!apiAvailable)("TC-114: schema /account web và API cho cùng kết quả", () => {
  it("cùng câu mật khẩu mới trùng mật khẩu hiện tại", async () => {
    const api = await loadApiSchemas();
    expect(ACCOUNT_MESSAGES.sameAsCurrent).toBe(api.ME_MESSAGES.sameAsCurrent);
  });

  it.each(PROFILE_CASES)("hồ sơ – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(profileFormSchema, input)).toEqual(outcome(api.updateProfileSchema, input));
  });

  it.each(PROFILE_FIELD_CASES)("hồ sơ – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(profileFormSchema, input)).toEqual(outcome(api.updateProfileSchema, input));
  });

  it("cùng câu ngày sinh / tuổi / giới tính", async () => {
    const api = await loadApiSchemas();
    expect(ACCOUNT_MESSAGES.birthDateInvalid).toBe(api.ME_MESSAGES.birthDateInvalid);
    expect(ACCOUNT_MESSAGES.ageRange).toBe(api.ME_MESSAGES.ageRange);
    expect(ACCOUNT_MESSAGES.genderInvalid).toBe(api.ME_MESSAGES.genderInvalid);
  });

  it.each(PASSWORD_CASES)("đổi mật khẩu – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(changePasswordFormSchema, input)).toEqual(
      outcome(api.changePasswordSchema, input),
    );
  });
});

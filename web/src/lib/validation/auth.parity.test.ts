import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { describe, expect, it } from "vitest";
import {
  AUTH_MESSAGES,
  RESET_MESSAGES,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetCodeSchema,
  resetPasswordSchema,
} from "./auth";

// TC-204 (BR-13): chạy CÙNG bộ dữ liệu TC-012..TC-026, TC-060..TC-063 qua schema của web và của API,
// so sánh kết quả hợp lệ / không hợp lệ, giá trị sau parse và câu thông báo từng ô.
// Nạp schema API trực tiếp từ api/src (không sao chép). Thiếu api/ đã cài: máy dev bỏ qua, CI báo
// lỗi (apiParityReady; job CI "web" cài api trước khi test).

const apiSchemaPath = fileURLToPath(
  new URL("../../../../api/src/modules/auth/auth.schema.ts", import.meta.url),
);
const apiZodPath = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([apiSchemaPath, apiZodPath]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schemas = {
  AUTH_MESSAGES: Record<string, string>;
  registerSchema: { safeParse: SafeParse };
  loginSchema: { safeParse: SafeParse };
  RESET_MESSAGES: Record<string, string>;
  resetCodeSchema: { safeParse: SafeParse };
  forgotPasswordSchema: { safeParse: SafeParse };
  resetPasswordSchema: { safeParse: SafeParse };
};

async function loadApiSchemas(): Promise<Schemas> {
  const mod: unknown = await import(/* @vite-ignore */ pathToFileURL(apiSchemaPath).href);
  return mod as Schemas;
}

/** Kết quả rút gọn để so sánh hai bên: hợp lệ + dữ liệu, hoặc danh sách [ô, câu]. */
function outcome(schema: { safeParse: SafeParse }, input: unknown) {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };
  const issues = (result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
  return { ok: false, issues };
}

const valid = {
  name: "Nguyễn Văn A",
  email: "qa1@test.local",
  password: "abcd1234",
  confirmPassword: "abcd1234",
};
const withPassword = (password: string) => ({ ...valid, password, confirmPassword: password });

const REGISTER_CASES: Array<[string, Record<string, unknown>]> = [
  ["hợp lệ", valid],
  ["TC-003 không có phone", valid],
  ["TC-004 phone rỗng", { ...valid, phone: "" }],
  ["TC-006 name có khoảng trắng", { ...valid, name: "   Trần B   " }],
  ["TC-005 email hoa + khoảng trắng", { ...valid, email: "  QA.Upper@Test.LOCAL  " }],
  ["TC-010 body rỗng", {}],
  ["TC-012 name 1 ký tự sau trim", { ...valid, name: "  A  " }],
  ["TC-012 name toàn khoảng trắng", { ...valid, name: "      " }],
  ["TC-012 name rỗng", { ...valid, name: "" }],
  ["TC-013 name 2", { ...valid, name: "An" }],
  ["TC-013 name 100", { ...valid, name: "ệ".repeat(100) }],
  ["my-account TL-6 name NFD 100 ký tự", { ...valid, name: "ệ".repeat(100).normalize("NFD") }],
  ["my-account TL-6 name NFD 101 ký tự", { ...valid, name: "ệ".repeat(101).normalize("NFD") }],
  ["TC-013 name 101", { ...valid, name: "a".repeat(101) }],
  // review L3: ký tự điều khiển / định dạng vô hình (mã thoát, file test không chứa ký tự vô hình)
  ["L3 name U+202E đảo hướng chữ", { ...valid, name: "Admin‮nimda" }],
  ["L3 name U+200B khoảng trắng độ rộng 0", { ...valid, name: "Bì​nh An" }],
  ["L3 name xuống dòng", { ...valid, name: "Bình\nAn" }],
  ["L3 name tab", { ...valid, name: "Bình\tAn" }],
  ["L3 name chỉ ký tự vô hình", { ...valid, name: "A​​" }],
  ["L3 name một U+200B", { ...valid, name: "​" }],
  ["L3 name 101 ký tự có U+202E", { ...valid, name: `${"a".repeat(100)}‮` }],
  ["L3 name dấu nháy, gạch nối vẫn hợp lệ", { ...valid, name: "O'Brien Lê-Hoàng" }],
  ["TC-014 name số", { ...valid, name: 123 }],
  ["TC-014 name null", { ...valid, name: null }],
  ["TC-014 name mảng", { ...valid, name: ["An"] }],
  ["TC-014 name object", { ...valid, name: {} }],
  ...["abc", "abc@", "@test.local", "a b@test.local", "a@@test.local", "a@test"].map(
    (email): [string, Record<string, unknown>] => [`TC-015 email ${email}`, { ...valid, email }],
  ),
  ["TC-016 email 191", { ...valid, email: `${"a".repeat(179)}@test.local` }],
  ["TC-016 email 192", { ...valid, email: `${"a".repeat(180)}@test.local` }],
  ["TC-016 email 191 + khoảng trắng", { ...valid, email: ` ${"a".repeat(179)}@test.local ` }],
  ["TC-017 thiếu email", { name: valid.name, password: "abcd1234", confirmPassword: "abcd1234" }],
  ["TC-017 email rỗng", { ...valid, email: "" }],
  ["TC-017 email khoảng trắng", { ...valid, email: "   " }],
  ["TC-018 mật khẩu 7", withPassword("abcd123")],
  ["TC-018 mật khẩu 8", withPassword("abcd1234")],
  ["TC-019 mật khẩu 64", withPassword("a1".repeat(32))],
  ["TC-019 mật khẩu 65", withPassword(`${"a1".repeat(32)}a`)],
  ["TC-020 chỉ chữ", withPassword("abcdefgh")],
  ["TC-020 chỉ số", withPassword("12345678")],
  ["TC-020 ký tự đặc biệt", withPassword("!@#$%^&*")],
  ["TC-021 Demo@12345", withPassword("Demo@12345")],
  ["TC-021 ABCD1234", withPassword("ABCD1234")],
  ["Q-QA-02 chữ có dấu", withPassword("ééééééé1")],
  ["TC-009 mật khẩu có khoảng trắng", withPassword(" abcd 1234 ")],
  ["TC-022 nhập lại không khớp", { ...valid, confirmPassword: "abcd12345" }],
  ["TC-023 khác hoa thường", { ...valid, confirmPassword: "ABCD1234" }],
  ["TC-023 thiếu confirmPassword", { name: valid.name, email: valid.email, password: "abcd1234" }],
  ...["912345678", "09123456789", "09123a5678", "1912345678", "+8491234567", "12345"].map(
    (phone): [string, Record<string, unknown>] => [`TC-024 phone ${phone}`, { ...valid, phone }],
  ),
  ...["  0912345678  ", "0912 345 678", "0912-345-678", "+84912345678", "+84 912-345-678"].map(
    (phone): [string, Record<string, unknown>] => [`TC-025 phone ${phone}`, { ...valid, phone }],
  ),
  ["TC-026 phone null", { ...valid, phone: null }],
  ["TC-026 phone số", { ...valid, phone: 912345678 }],
  ["TC-043 trường lạ", { ...valid, role: "ADMIN", id: 999, passwordHash: "$2b$10$abc" }],
];

const LOGIN_CASES: Array<[string, Record<string, unknown>]> = [
  ["hợp lệ", { email: "  A.Login@Test.LOCAL ", password: "abcd1234" }],
  ["TC-060 thiếu email", { password: "abcd1234" }],
  ["TC-060 thiếu password", { email: "a@test.local" }],
  ["TC-060 password rỗng", { email: "a@test.local", password: "" }],
  ["TC-060 email abc", { email: "abc", password: "abcd1234" }],
  ["TC-061 mật khẩu 65", { email: "a@test.local", password: "a".repeat(65) }],
  ["TC-061 email 192", { email: `${"a".repeat(180)}@test.local`, password: "x" }],
  ["TC-062 mật khẩu ngắn", { email: "a@test.local", password: "abc" }],
  ["TC-063 email object", { email: { $ne: null }, password: "x" }],
  ["TC-063 email injection", { email: "' OR '1'='1", password: "x" }],
  ["TC-063 password injection", { email: "a@test.local", password: "' OR '1'='1" }],
];

// forgot-password-otp (TC-1015..TC-1017, TC-1080): cùng bộ dữ liệu cho schema quên mật khẩu.
const resetValid = {
  email: "an@gmail.com",
  code: "012345",
  newPassword: "MatKhau2026",
  confirmPassword: "MatKhau2026",
};
const CODE_CASES: Array<[string, unknown]> = [
  ["012345", "012345"],
  ["có khoảng trắng", "012 345"],
  ["có gạch", "012-345"],
  ["5 số", "12345"],
  ["7 số", "1234567"],
  ["có chữ", "12a456"],
  ["rỗng", ""],
  ["thiếu", undefined],
  ["số (không phải chuỗi)", 123456],
];
const FORGOT_CASES: Array<[string, Record<string, unknown>]> = [
  ["hợp lệ", { email: " An@Gmail.com " }],
  ["thiếu email", {}],
  ["email rỗng", { email: "" }],
  ["email abc", { email: "abc" }],
  ["email 191", { email: `${"a".repeat(179)}@test.local` }],
  ["email 192", { email: `${"a".repeat(180)}@test.local` }],
];
const RESET_CASES: Array<[string, Record<string, unknown>]> = [
  ["hợp lệ", resetValid],
  ["mã 012 345", { ...resetValid, code: "012 345" }],
  ["mã 5 số", { ...resetValid, code: "12345" }],
  ["mật khẩu rỗng", { ...resetValid, newPassword: "", confirmPassword: "" }],
  ["mật khẩu 7", { ...resetValid, newPassword: "abcd123", confirmPassword: "abcd123" }],
  ["mật khẩu 8", { ...resetValid, newPassword: "abcd1234", confirmPassword: "abcd1234" }],
  ["mật khẩu 65", { ...resetValid, newPassword: `${"a1".repeat(32)}a`, confirmPassword: "x" }],
  ["chỉ chữ", { ...resetValid, newPassword: "abcdefgh", confirmPassword: "abcdefgh" }],
  ["chỉ số", { ...resetValid, newPassword: "12345678", confirmPassword: "12345678" }],
  ["nhập lại lệch", { ...resetValid, confirmPassword: "MatKhau2027" }],
  ["thiếu nhập lại", { email: resetValid.email, code: "012345", newPassword: "MatKhau2026" }],
  ["body rỗng", {}],
];

describe.skipIf(!apiAvailable)("TC-204: schema web và API cho cùng kết quả (BR-13)", () => {
  it("cùng bộ câu thông báo (trừ câu body không phải JSON chỉ API có)", async () => {
    const api = await loadApiSchemas();
    const apiMessages = { ...api.AUTH_MESSAGES };
    delete apiMessages.bodyInvalid;
    expect(AUTH_MESSAGES).toEqual(apiMessages);
  });

  it.each(REGISTER_CASES)("đăng ký – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(registerSchema, input)).toEqual(outcome(api.registerSchema, input));
  });

  it.each(LOGIN_CASES)("đăng nhập – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(loginSchema, input)).toEqual(outcome(api.loginSchema, input));
  });

  it("forgot-password-otp: cùng câu thông báo mã", async () => {
    const api = await loadApiSchemas();
    expect(RESET_MESSAGES).toEqual(api.RESET_MESSAGES);
  });

  it.each(CODE_CASES)("mã xác nhận – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(resetCodeSchema, input)).toEqual(outcome(api.resetCodeSchema, input));
  });

  it.each(FORGOT_CASES)("quên mật khẩu – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(forgotPasswordSchema, input)).toEqual(outcome(api.forgotPasswordSchema, input));
  });

  it.each(RESET_CASES)("đặt lại mật khẩu – %s", async (_, input) => {
    const api = await loadApiSchemas();
    expect(outcome(resetPasswordSchema, input)).toEqual(outcome(api.resetPasswordSchema, input));
  });
});

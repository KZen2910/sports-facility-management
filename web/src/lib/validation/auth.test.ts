import { describe, expect, it } from "vitest";
import { AUTH_MESSAGES as M, loginSchema, registerSchema } from "./auth";

// TC-204 (BR-13): chép nguyên bộ dữ liệu của api/src/modules/auth/auth.schema.test.ts để chứng minh
// schema form của web cho cùng kết quả và cùng câu thông báo với schema của API.
// Không import thẳng schema của API vì job CI của web không cài thư viện của api/.
// Khác duy nhất: bỏ test "body không phải object" (form luôn gửi object).

const valid = {
  name: "Nguyễn Văn A",
  email: "qa@test.local",
  password: "abcd1234",
  confirmPassword: "abcd1234",
};

// Trả về danh sách [field, message] của các lỗi, hoặc [] nếu hợp lệ.
const errorsOf = (
  input: unknown,
  schema: typeof registerSchema | typeof loginSchema = registerSchema,
) => {
  const r = schema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => [i.path.join("."), i.message] as const);
};

const parseRegister = (input: unknown) => registerSchema.parse(input);

describe("registerSchema – họ tên (BR-01)", () => {
  it("TC-006: bỏ khoảng trắng hai đầu", () => {
    expect(parseRegister({ ...valid, name: "   Trần B   " }).name).toBe("Trần B");
  });

  it("TC-012: còn 1 ký tự sau trim thì sai độ dài; toàn khoảng trắng hoặc rỗng là chưa nhập", () => {
    expect(errorsOf({ ...valid, name: "  A  " })).toEqual([["name", M.nameLength]]);
    expect(errorsOf({ ...valid, name: "      " })).toEqual([["name", M.nameRequired]]);
    expect(errorsOf({ ...valid, name: "" })).toEqual([["name", M.nameRequired]]);
  });

  it("TC-013: biên 2 và 100 ký tự hợp lệ, 101 ký tự sai", () => {
    expect(errorsOf({ ...valid, name: "An" })).toEqual([]);
    expect(errorsOf({ ...valid, name: "ệ".repeat(100) })).toEqual([]);
    expect(errorsOf({ ...valid, name: "a".repeat(101) })).toEqual([["name", M.nameLength]]);
  });

  it("TC-014: sai kiểu không ném exception, báo lỗi ở name", () => {
    for (const name of [123, ["An"], {}]) {
      expect(() => registerSchema.safeParse({ ...valid, name })).not.toThrow();
      expect(errorsOf({ ...valid, name })).toEqual([["name", M.nameLength]]);
    }
    expect(errorsOf({ ...valid, name: null })).toEqual([["name", M.nameRequired]]);
  });
});

describe("registerSchema – email (BR-02)", () => {
  it("BE-4: trim và đổi về chữ thường", () => {
    expect(parseRegister({ ...valid, email: " A@Gmail.com " }).email).toBe("a@gmail.com");
    expect(parseRegister({ ...valid, email: "  QA.Upper@Test.LOCAL  " }).email).toBe(
      "qa.upper@test.local",
    );
  });

  it.each(["abc", "abc@", "@test.local", "a b@test.local", "a@@test.local", "a@test"])(
    "TC-015: %s không hợp lệ",
    (email) => {
      expect(errorsOf({ ...valid, email })).toEqual([["email", M.emailInvalid]]);
    },
  );

  it("TC-016: 191 ký tự hợp lệ, 192 sai, khoảng trắng hai đầu không tính vào độ dài", () => {
    const e191 = `${"a".repeat(191 - "@test.local".length)}@test.local`;
    expect(e191).toHaveLength(191);
    expect(errorsOf({ ...valid, email: e191 })).toEqual([]);
    expect(errorsOf({ ...valid, email: `a${e191}` })).toEqual([["email", M.emailInvalid]]);
    expect(parseRegister({ ...valid, email: ` ${e191} ` }).email).toBe(e191);
  });

  it("TC-017: thiếu, rỗng hoặc toàn khoảng trắng → 'Vui lòng nhập email'", () => {
    const { email: _omit, ...noEmail } = valid;
    expect(errorsOf(noEmail)).toEqual([["email", M.emailRequired]]);
    expect(errorsOf({ ...valid, email: "" })).toEqual([["email", M.emailRequired]]);
    expect(errorsOf({ ...valid, email: "   " })).toEqual([["email", M.emailRequired]]);
  });
});

describe("registerSchema – mật khẩu (BR-03)", () => {
  const withPassword = (password: string) => ({ ...valid, password, confirmPassword: password });

  it("TC-018: 7 ký tự sai, 8 ký tự hợp lệ", () => {
    expect(errorsOf(withPassword("abcd123"))).toEqual([["password", M.passwordPolicy]]);
    expect(errorsOf(withPassword("abcd1234"))).toEqual([]);
  });

  it("TC-019: 64 ký tự hợp lệ, 65 ký tự báo 'tối đa 64'", () => {
    expect(errorsOf(withPassword("a1".repeat(32)))).toEqual([]);
    expect(errorsOf(withPassword(`${"a1".repeat(32)}a`))).toEqual([["password", M.passwordMax]]);
  });

  it.each(["abcdefgh", "12345678", "!@#$%^&*", "đđđđđđđ1", "ééééééé1"])(
    "TC-020 / Q-QA-02: %s thiếu chữ Latin hoặc số",
    (password) => {
      expect(errorsOf(withPassword(password))).toEqual([["password", M.passwordPolicy]]);
    },
  );

  it("TC-021: ký tự đặc biệt được phép, chữ hoa tính là chữ", () => {
    expect(errorsOf(withPassword("Demo@12345"))).toEqual([]);
    expect(errorsOf(withPassword("ABCD1234"))).toEqual([]);
  });

  it("TC-009: không trim mật khẩu", () => {
    expect(parseRegister(withPassword(" abcd 1234 ")).password).toBe(" abcd 1234 ");
  });

  it("Q-QA-05: mật khẩu trống → 'Vui lòng nhập mật khẩu'", () => {
    expect(errorsOf({ ...valid, password: "" })).toContainEqual(["password", M.passwordRequired]);
  });

  it("TC-022: nhập lại không khớp", () => {
    expect(errorsOf({ ...valid, confirmPassword: "abcd12345" })).toEqual([
      ["confirmPassword", M.confirmMismatch],
    ]);
  });

  it("TC-023: khác hoa thường không khớp; thiếu confirmPassword → 'Vui lòng nhập lại mật khẩu'", () => {
    expect(errorsOf({ ...valid, confirmPassword: "ABCD1234" })).toEqual([
      ["confirmPassword", M.confirmMismatch],
    ]);
    const { confirmPassword: _omit, ...noConfirm } = valid;
    expect(errorsOf(noConfirm)).toEqual([["confirmPassword", M.confirmRequired]]);
  });
});

describe("registerSchema – số điện thoại (BR-04, Q-QA-03/04)", () => {
  it.each(["912345678", "09123456789", "09123a5678", "1912345678", "+8491234567"])(
    "TC-024: %s không hợp lệ",
    (phone) => {
      expect(errorsOf({ ...valid, phone })).toEqual([["phone", M.phoneInvalid]]);
    },
  );

  it.each([
    ["  0912345678  ", "0912345678"],
    ["0912 345 678", "0912345678"],
    ["0912-345-678", "0912345678"],
    ["+84912345678", "0912345678"],
    ["+84 912-345-678", "0912345678"],
  ])("TC-025 / Q-QA-03: %s được chuẩn hoá thành %s", (phone, expected) => {
    expect(parseRegister({ ...valid, phone }).phone).toBe(expected);
  });

  it("TC-003 / TC-004 / TC-026: không gửi, chuỗi rỗng hoặc null đều coi như không nhập", () => {
    expect(parseRegister(valid).phone).toBeUndefined();
    expect(parseRegister({ ...valid, phone: "" }).phone).toBeUndefined();
    expect(parseRegister({ ...valid, phone: "   " }).phone).toBeUndefined();
    expect(parseRegister({ ...valid, phone: null }).phone).toBeUndefined();
  });

  it("TC-026: phone kiểu số → lỗi ở phone", () => {
    expect(errorsOf({ ...valid, phone: 912345678 })).toEqual([["phone", M.phoneInvalid]]);
  });
});

describe("registerSchema – toàn bộ body", () => {
  it("TC-010 / Q-QA-05: body {} báo đủ 4 trường bắt buộc bằng câu 'Vui lòng nhập ...'", () => {
    expect(errorsOf({})).toEqual([
      ["name", M.nameRequired],
      ["email", M.emailRequired],
      ["password", M.passwordRequired],
      ["confirmPassword", M.confirmRequired],
    ]);
  });

  it("TC-043: bỏ trường lạ role, id, passwordHash", () => {
    const data = parseRegister({ ...valid, role: "ADMIN", id: 999, passwordHash: "$2b$10$abc" });
    expect(data).not.toHaveProperty("role");
    expect(data).not.toHaveProperty("id");
    expect(data).not.toHaveProperty("passwordHash");
  });
});

describe("loginSchema (TC-060, TC-061)", () => {
  const login = { email: "qa@test.local", password: "x" };

  it("chỉ kiểm tra có nhập mật khẩu, không áp BR-03", () => {
    expect(errorsOf(login, loginSchema)).toEqual([]);
  });

  it("trim + lowercase email", () => {
    expect(loginSchema.parse({ ...login, email: "  A.LOGIN@TEST.LOCAL " }).email).toBe(
      "a.login@test.local",
    );
  });

  it("TC-060: thiếu email, thiếu / rỗng mật khẩu, email sai", () => {
    expect(errorsOf({ password: "x" }, loginSchema)).toEqual([["email", M.emailRequired]]);
    expect(errorsOf({ email: login.email }, loginSchema)).toEqual([
      ["password", M.passwordRequired],
    ]);
    expect(errorsOf({ ...login, password: "" }, loginSchema)).toEqual([
      ["password", M.passwordRequired],
    ]);
    expect(errorsOf({ ...login, email: "abc" }, loginSchema)).toEqual([["email", M.emailInvalid]]);
  });

  it("TC-061: mật khẩu 65 ký tự, email 192 ký tự → lỗi", () => {
    expect(errorsOf({ ...login, password: "a".repeat(65) }, loginSchema)).toEqual([
      ["password", M.passwordMax],
    ]);
    const e192 = `${"a".repeat(192 - "@test.local".length)}@test.local`;
    expect(errorsOf({ ...login, email: e192 }, loginSchema)).toEqual([["email", M.emailInvalid]]);
  });

  it("TC-063: email kiểu object (NoSQL injection) → lỗi email", () => {
    expect(errorsOf({ ...login, email: { $ne: null } }, loginSchema)).toEqual([
      ["email", M.emailInvalid],
    ]);
  });
});

describe("Form trống (giá trị mặc định của React Hook Form là chuỗi rỗng)", () => {
  it("TC-203 / TC-211: mọi ô trống → 'Vui lòng nhập ...', SĐT trống không lỗi", () => {
    const empty = { name: "", email: "", password: "", confirmPassword: "", phone: "" };
    expect(errorsOf(empty)).toEqual([
      ["name", M.nameRequired],
      ["email", M.emailRequired],
      ["password", M.passwordRequired],
      ["confirmPassword", M.confirmRequired],
    ]);
    expect(errorsOf({ email: "", password: "" }, loginSchema)).toEqual([
      ["email", M.emailRequired],
      ["password", M.passwordRequired],
    ]);
  });

  it("SĐT để trống thì không gửi lên API", () => {
    expect(parseRegister({ ...valid, phone: "" }).phone).toBeUndefined();
  });
});

describe("Câu thông báo trùng với API (BR-13)", () => {
  it("giữ đúng nguyên văn các câu trong api/src/modules/auth/auth.schema.ts", () => {
    expect(M).toEqual({
      nameRequired: "Vui lòng nhập họ tên",
      nameLength: "Họ tên cần từ 2 đến 100 ký tự",
      nameInvalidChars: "Họ tên chứa ký tự không hợp lệ",
      emailRequired: "Vui lòng nhập email",
      emailInvalid: "Email không hợp lệ",
      passwordRequired: "Vui lòng nhập mật khẩu",
      passwordPolicy: "Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số",
      passwordMax: "Mật khẩu tối đa 64 ký tự",
      confirmRequired: "Vui lòng nhập lại mật khẩu",
      confirmMismatch: "Mật khẩu nhập lại không khớp",
      phoneInvalid: "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0",
    });
  });
});

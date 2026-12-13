import { describe, expect, it } from "vitest";
import {
  AUTH_MESSAGES as M,
  RESET_MESSAGES,
  confirmSchema,
  forgotPasswordSchema,
  loginSchema,
  nameSchema,
  newPasswordSchema,
  phoneSchema,
  registerSchema,
  requiredPassword,
  resetCodeSchema,
  resetPasswordSchema,
} from "./auth.schema";

// Unit test cho schema đăng ký / đăng nhập (test-cases.md nhóm 2, TC-043, TC-060, TC-061).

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

describe("registerSchema – họ tên có ký tự điều khiển / định dạng (review L3)", () => {
  // Viết bằng mã thoát để file test không chứa ký tự vô hình
  const bad = [
    // \p{Cc}
    "\u0000",
    "\u0007",
    "\t",
    "\n",
    "\r",
    "\u007F",
    "\u0085",
    // \p{Cf}
    "\u00AD",
    "\u200B",
    "\u200C",
    "\u200D",
    "\u200E",
    "\u200F",
    "\u202A",
    "\u202B",
    "\u202C",
    "\u202D",
    "\u202E",
    "\u2066",
    "\u2067",
    "\u2068",
    "\u2069",
    "\u2060",
    "\uFEFF",
  ];

  it("ký tự ở giữa tên → 400 'Họ tên chứa ký tự không hợp lệ'", () => {
    expect(M.nameInvalidChars).toBe("Họ tên chứa ký tự không hợp lệ");
    for (const ch of bad) {
      const code = `U+${ch.codePointAt(0)?.toString(16)}`;
      expect(errorsOf({ ...valid, name: `Nguyễn${ch}Văn A` }), code).toEqual([
        ["name", M.nameInvalidChars],
      ]);
    }
  });

  it("giả mạo hướng chữ (RLO) và tên chỉ gồm ký tự vô hình bị chặn", () => {
    expect(errorsOf({ ...valid, name: "Admin\u202Enimda" })).toContainEqual([
      "name",
      M.nameInvalidChars,
    ]);
    expect(errorsOf({ ...valid, name: "A\u200B\u200B" })).toContainEqual([
      "name",
      M.nameInvalidChars,
    ]);
  });

  it("chữ Việt, dấu nháy, gạch nối, khoảng trắng thường vẫn hợp lệ; nameSchema (sửa hồ sơ) cùng quy tắc", () => {
    for (const name of ["Nguyễn Thị Ánh Tuyết", "O'Brien Đặng", "Lê-Hoàng Minh", "Mai  An"]) {
      expect(errorsOf({ ...valid, name }), name).toEqual([]);
    }
    expect(nameSchema.safeParse("Trần\u200BB").success).toBe(false);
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

  it("body không phải object (ví dụ form-urlencoded không được đọc) → lỗi tiếng Việt", () => {
    expect(errorsOf(undefined)).toEqual([["", M.bodyInvalid]]);
    expect(errorsOf("name=An")).toEqual([["", M.bodyInvalid]]);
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

// my-account TC-043, TC-093 (design 2.1 [TL-6]): họ tên chuẩn hoá NFC ở cả đăng ký; schema dùng chung
describe("registerSchema – họ tên NFC (my-account TL-6)", () => {
  const nfd = "Nguyễn Văn Bình".normalize("NFD");

  it("my-account TC-043: tên dạng NFD được lưu dạng NFC", () => {
    expect(nfd).not.toBe("Nguyễn Văn Bình");
    expect(parseRegister({ ...valid, name: nfd }).name).toBe("Nguyễn Văn Bình".normalize("NFC"));
  });

  it("my-account TC-043: tên 100 chữ NFC (NFD dài hơn 100 mã) vẫn hợp lệ; 101 chữ thì không", () => {
    const hundred = "ệ".repeat(100);
    expect(hundred.normalize("NFD").length).toBeGreaterThan(100);
    expect(errorsOf({ ...valid, name: hundred.normalize("NFD") })).toEqual([]);
    expect(errorsOf({ ...valid, name: "ệ".repeat(101).normalize("NFD") })).toEqual([
      ["name", M.nameLength],
    ]);
  });

  it("my-account TC-093: export nameSchema, phoneSchema, newPasswordSchema, requiredPassword, confirmSchema", () => {
    expect(nameSchema.parse(`  ${nfd}  `)).toBe("Nguyễn Văn Bình");
    expect(phoneSchema.parse("+84 912 345 678")).toBe("0912345678");
    expect(phoneSchema.parse("")).toBeUndefined();
    expect(newPasswordSchema.safeParse("abcdefgh").success).toBe(false);
    expect(requiredPassword.safeParse("abc").success).toBe(true);
    expect(confirmSchema.safeParse("").success).toBe(false);
  });
});

// forgot-password-otp BE-4: TC-1015, TC-1016, TC-1017 (phần schema), AC-01.4
describe("forgotPasswordSchema", () => {
  it("chuẩn hoá email (trim, chữ thường); trường lạ → lỗi; thiếu / sai định dạng → câu của auth", () => {
    expect(forgotPasswordSchema.parse({ email: " An@Gmail.com " })).toEqual({
      email: "an@gmail.com",
    });
    expect(forgotPasswordSchema.safeParse({ email: "a@b.vn", role: "ADMIN" }).success).toBe(false);
    expect(errorsOf({}, forgotPasswordSchema as never)).toEqual([["email", M.emailRequired]]);
    expect(errorsOf({ email: "abc" }, forgotPasswordSchema as never)).toEqual([
      ["email", M.emailInvalid],
    ]);
    expect(forgotPasswordSchema.safeParse(undefined).success).toBe(false);
  });

  it("TC-992: email đúng 191 ký tự hợp lệ; 192 ký tự → sai", () => {
    const at = "@test.local";
    const ok = `${"a".repeat(191 - at.length)}${at}`;
    expect(ok).toHaveLength(191);
    expect(forgotPasswordSchema.safeParse({ email: ok }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: `a${ok}` }).success).toBe(false);
  });
});

describe("resetCodeSchema", () => {
  it("TC-1003: bỏ khoảng trắng và dấu '-', giữ số 0 ở đầu", () => {
    for (const raw of ["012345", "012 345", "012-345", " 012 - 345 "]) {
      expect(resetCodeSchema.parse(raw)).toBe("012345");
    }
  });

  it.each(["12345", "1234567", "12a456", "", "      "])("TC-1015: %j → câu 6 chữ số", (raw) => {
    const r = resetCodeSchema.safeParse(raw);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(RESET_MESSAGES.codeInvalid);
  });

  it("TC-1015: thiếu, null, số (không phải chuỗi) → cùng câu", () => {
    for (const v of [undefined, null, 123456]) {
      expect(resetCodeSchema.safeParse(v).error?.issues[0]?.message).toBe(
        RESET_MESSAGES.codeInvalid,
      );
    }
  });
});

describe("resetPasswordSchema", () => {
  const ok = {
    email: "An@Test.local ",
    code: "012-345",
    newPassword: "MatKhau2026",
    confirmPassword: "MatKhau2026",
  };
  const reset = (input: unknown) => errorsOf(input, resetPasswordSchema as never);

  it("hợp lệ: chuẩn hoá email và mã", () => {
    expect(resetPasswordSchema.parse(ok)).toEqual({
      email: "an@test.local",
      code: "012345",
      newPassword: "MatKhau2026",
      confirmPassword: "MatKhau2026",
    });
  });

  it("TC-1017: trường lạ → lỗi (strictObject)", () => {
    expect(resetPasswordSchema.safeParse({ ...ok, role: "ADMIN" }).success).toBe(false);
  });

  it("TC-1017: mật khẩu đúng 8 và đúng 64 ký tự hợp lệ", () => {
    const eight = "abcdefg1";
    const sixtyFour = `${"a".repeat(63)}1`;
    for (const pw of [eight, sixtyFour]) {
      expect(reset({ ...ok, newPassword: pw, confirmPassword: pw })).toEqual([]);
    }
  });

  it("TC-1016: câu mật khẩu đúng AUTH_MESSAGES của form đăng ký", () => {
    const pwErr = (newPassword: unknown, confirmPassword: unknown = newPassword) =>
      reset({ ...ok, newPassword, confirmPassword });
    expect(pwErr("", "x")).toEqual([["newPassword", M.passwordRequired]]);
    expect(pwErr("abc1234")).toEqual([["newPassword", M.passwordPolicy]]);
    expect(pwErr("a".repeat(63) + "12")).toEqual([["newPassword", M.passwordMax]]);
    expect(pwErr("abcdefghij")).toEqual([["newPassword", M.passwordPolicy]]);
    expect(pwErr("1234567890")).toEqual([["newPassword", M.passwordPolicy]]);
    // Như form đăng ký: ô nhập lại trống báo "Vui lòng nhập lại mật khẩu" trước (câu so khớp đến sau)
    expect(pwErr("MatKhau2026", "")[0]).toEqual(["confirmPassword", M.confirmRequired]);
    const { confirmPassword: _omit, ...noConfirm } = ok;
    expect(reset(noConfirm)[0]).toEqual(["confirmPassword", M.confirmRequired]);
    expect(pwErr("MatKhau2026", "MatKhau2027")).toEqual([["confirmPassword", M.confirmMismatch]]);
  });

  it("không bắt mật khẩu mới khác mật khẩu cũ (Q9): schema không có trường mật khẩu cũ", () => {
    expect(reset({ ...ok, currentPassword: "MatKhau2026" })).not.toEqual([]);
  });
});

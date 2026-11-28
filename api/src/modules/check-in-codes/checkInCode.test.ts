import { describe, expect, it } from "vitest";
import { expSecondsOf, signCheckInCode, verifyCheckInCode } from "./checkInCode";

const SECRET = "unit_test_secret_for_qr_codes_0123456789_abcdef";
const OTHER_SECRET = "another_unit_test_secret_0123456789_abcdefghij";
const EXP = 1_800_000_000; // giây Unix
const NOW = new Date((EXP - 3600) * 1000);
const code = signCheckInCode(42, EXP, SECRET);

const swap = (s: string, i: number, c: string) => s.slice(0, i) + c + s.slice(i + 1);

describe("signCheckInCode / verifyCheckInCode", () => {
  it("dạng SFC1.<id>.<exp>.<sig 22 ký tự base64url>", () => {
    expect(code).toMatch(/^SFC1\.42\.1800000000\.[A-Za-z0-9_-]{22}$/);
  });

  it("ký rồi kiểm lại đúng, trả id và exp", () => {
    expect(verifyCheckInCode(code, SECRET, NOW)).toEqual({ ok: true, bookingId: 42, exp: EXP });
  });

  it("cùng đầu vào cho cùng mã; khác bí mật cho chữ ký khác và bị từ chối", () => {
    expect(signCheckInCode(42, EXP, SECRET)).toBe(code);
    expect(signCheckInCode(42, EXP, OTHER_SECRET)).not.toBe(code);
    expect(verifyCheckInCode(code, OTHER_SECRET, NOW)).toEqual({ ok: false, reason: "INVALID" });
  });

  it("sửa từng ký tự của sig (sang ký tự khác) đều bị từ chối", () => {
    const start = code.lastIndexOf(".") + 1;
    for (let i = start; i < code.length; i++) {
      const original = code.charAt(i);
      for (const c of ["A", "B", "_", "-", "0"]) {
        if (c === original) continue;
        expect(verifyCheckInCode(swap(code, i, c), SECRET, NOW)).toEqual({
          ok: false,
          reason: "INVALID",
        });
      }
    }
  });

  it("đổi id hoặc đổi exp (giữ sig) bị từ chối", () => {
    const sig = code.split(".")[3] ?? "";
    expect(verifyCheckInCode(`SFC1.43.${EXP}.${sig}`, SECRET, NOW).ok).toBe(false);
    expect(verifyCheckInCode(`SFC1.42.${EXP + 1}.${sig}`, SECRET, NOW).ok).toBe(false);
    expect(verifyCheckInCode(`SFC1.42.${EXP + 86_400}.${sig}`, SECRET, NOW).ok).toBe(false);
  });

  it("sai tiền tố phiên bản bị từ chối kể cả khi chữ ký khớp với tiền tố đó", () => {
    const rest = code.slice("SFC1".length);
    for (const prefix of ["SFC2", "sfc1", "SFC", "XFC1", ""]) {
      expect(verifyCheckInCode(`${prefix}${rest}`, SECRET, NOW).ok).toBe(false);
    }
  });

  it("chuỗi rỗng, quá dài, thiếu / thừa phần, ký tự lạ → INVALID", () => {
    const sig = code.split(".")[3] ?? "";
    const bad = [
      "",
      " ",
      "x".repeat(101),
      `${code}${"a".repeat(80)}`,
      `SFC1.42.${EXP}`,
      `${code}.extra`,
      `SFC1.42.${EXP}.${sig.slice(1)}`,
      `SFC1.42.${EXP}.${sig}a`,
      ` ${code}`,
      `${code} `,
      `${code}\n`,
      `SFC1.42.${EXP}.${swap(sig, 3, "+")}`,
      `SFC1.42.${EXP}.${swap(sig, 3, "é")}`,
      `SFC1.042.${EXP}.${sig}`,
      `SFC1.0.${EXP}.${sig}`,
      `SFC1.-1.${EXP}.${sig}`,
      `SFC1.1e3.${EXP}.${sig}`,
      `SFC1.99999999999.${EXP}.${sig}`,
      `SFC1.2147483648.${EXP}.${sig}`,
      `SFC1.42.${"9".repeat(13)}.${sig}`,
      `SFC1.42.0.${sig}`,
      `SFC1..${EXP}.${sig}`,
    ];
    for (const value of bad) {
      expect(verifyCheckInCode(value, SECRET, NOW)).toEqual({ ok: false, reason: "INVALID" });
    }
  });

  it("hết hạn đúng ranh giới: trước exp 1 mili giây còn hạn, đúng exp thì hết hạn", () => {
    expect(verifyCheckInCode(code, SECRET, new Date(EXP * 1000 - 1)).ok).toBe(true);
    expect(verifyCheckInCode(code, SECRET, new Date(EXP * 1000))).toEqual({
      ok: false,
      reason: "EXPIRED",
    });
    expect(verifyCheckInCode(code, SECRET, new Date(EXP * 1000 + 1))).toEqual({
      ok: false,
      reason: "EXPIRED",
    });
  });

  it("mã hết hạn nhưng sai chữ ký vẫn là INVALID (không lộ trạng thái hạn cho mã giả)", () => {
    const forged = swap(code, code.length - 1, code.endsWith("A") ? "B" : "A");
    expect(verifyCheckInCode(forged, SECRET, new Date(EXP * 1000 + 5000))).toEqual({
      ok: false,
      reason: "INVALID",
    });
  });
});

describe("expSecondsOf", () => {
  it("đổi Date sang giây Unix, bỏ phần mili giây", () => {
    expect(expSecondsOf(new Date(1_800_000_000_999))).toBe(1_800_000_000);
  });
});

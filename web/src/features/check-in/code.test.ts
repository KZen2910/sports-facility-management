import { describe, expect, it } from "vitest";
import { isCheckInCode, normalizeCode } from "./code";

const SIG = "AbCdEfGhIjKlMnOpQrSt-_";
const VALID = `SFC1.123.1795000000.${SIG}`;

describe("normalizeCode", () => {
  it("bỏ khoảng trắng và xuống dòng", () => {
    expect(normalizeCode(`  SFC1.1.2.${SIG}\n`)).toBe(`SFC1.1.2.${SIG}`);
    expect(normalizeCode("SFC1. 1 .2.\tabc")).toBe("SFC1.1.2.abc");
  });
});

describe("isCheckInCode", () => {
  it("nhận mã đúng dạng (kể cả có khoảng trắng thừa)", () => {
    expect(isCheckInCode(VALID)).toBe(true);
    expect(isCheckInCode(` ${VALID} `)).toBe(true);
  });

  it.each([
    ["rỗng", ""],
    ["URL", "https://example.com/abc"],
    ["sai phiên bản", `SFC2.123.1795000000.${SIG}`],
    ["thiếu chữ ký", "SFC1.123.1795000000."],
    ["chữ ký ngắn", "SFC1.123.1795000000.abc"],
    ["chữ ký dài", `SFC1.123.1795000000.${SIG}x`],
    ["id không phải số", `SFC1.abc.1795000000.${SIG}`],
    ["ký tự lạ trong chữ ký", `SFC1.123.1795000000.${SIG.slice(0, 21)}!`],
  ])("từ chối %s", (_name, value) => {
    expect(isCheckInCode(value)).toBe(false);
  });
});

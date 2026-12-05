import { describe, expect, it } from "vitest";
import { fallbackFileName, resolveFileName } from "./filename";

// excel-export TC-L07 (BR-11, bảo mật): tên file từ Content-Disposition.

const FALLBACK = "bao-cao-dat-san_2026-11-01_2026-11-30.xlsx";
const NAME = "bao-cao-dat-san_clb-sao-mai_2026-11-01_2026-11-30.xlsx";

describe("resolveFileName", () => {
  it("ưu tiên filename* hơn filename", () => {
    expect(
      resolveFileName(`attachment; filename="khac.xlsx"; filename*=UTF-8''${NAME}`, FALLBACK),
    ).toBe(NAME);
  });
  it("chỉ có filename", () => {
    expect(resolveFileName(`attachment; filename="${NAME}"`, FALLBACK)).toBe(NAME);
    expect(resolveFileName(`attachment; filename=${NAME}`, FALLBACK)).toBe(NAME);
  });
  it("filename* mã hoá %xx ra ký tự không an toàn → bỏ, dùng filename hoặc dự phòng", () => {
    expect(resolveFileName("attachment; filename*=UTF-8''b%C3%A1o-c%C3%A1o.xlsx", FALLBACK)).toBe(
      FALLBACK,
    );
    expect(
      resolveFileName(`attachment; filename="${NAME}"; filename*=UTF-8''b%C3%A1o.xlsx`, FALLBACK),
    ).toBe(NAME);
  });
  it("thiếu header hoặc thiếu tên → dựng theo BR-11", () => {
    expect(resolveFileName(null, FALLBACK)).toBe(FALLBACK);
    expect(resolveFileName("attachment", FALLBACK)).toBe(FALLBACK);
  });
  it.each([
    "../x.xlsx",
    'a"b.xlsx',
    "a\r\nb.xlsx",
    "con.xlsx",
    "NUL.xlsx",
    "lpt1.xlsx",
    "..xlsx",
    "a..b.xlsx",
    "a/b.xlsx",
    "a\\b.xlsx",
    "bao-cao.exe",
    "bao-cao.xlsx.html",
    ".xlsx",
    "%zz.xlsx",
  ])("tên không an toàn %j → dùng dự phòng", (bad) => {
    expect(resolveFileName(`attachment; filename="${bad}"`, FALLBACK)).toBe(FALLBACK);
    expect(
      resolveFileName(`attachment; filename*=UTF-8''${encodeURIComponent(bad)}`, FALLBACK),
    ).toBe(FALLBACK);
  });
  it("tên cuối cùng chỉ gồm [a-z0-9._-] và đuôi .xlsx", () => {
    expect(resolveFileName(`attachment; filename="${NAME}"`, FALLBACK)).toMatch(
      /^[a-z0-9._-]+\.xlsx$/,
    );
  });
});

describe("fallbackFileName", () => {
  it("có và không có slug cụm", () => {
    expect(fallbackFileName("2026-11-01", "2026-11-30")).toBe(FALLBACK);
    expect(fallbackFileName("2026-11-01", "2026-11-30", "clb-sao-mai")).toBe(NAME);
  });
  it("slug hoặc ngày lạ bị bỏ", () => {
    expect(fallbackFileName("2026-11-01", "x", "../Abc")).toBe("bao-cao-dat-san_2026-11-01.xlsx");
  });
});

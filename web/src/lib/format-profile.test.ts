import { describe, expect, it } from "vitest";
import { formatVnDateInput, maskVnDateInput, parseVnDateInput } from "./format";

describe("ngày sinh dd/MM/yyyy ↔ yyyy-MM-dd (account-tabs FE-1)", () => {
  it.each([
    ["15/03/2000", "2000-03-15"],
    ["29/02/2000", "2000-02-29"],
    [" 01/01/1990 ", "1990-01-01"],
  ])("parseVnDateInput %j → %s", (text, iso) => {
    expect(parseVnDateInput(text)).toBe(iso);
  });

  it.each(["", "31/02/2000", "29/02/2001", "2000-03-15", "1/1/2000", "aa/bb/cccc", "15/13/2000"])(
    "parseVnDateInput %j → null",
    (text) => {
      expect(parseVnDateInput(text)).toBeNull();
    },
  );

  it("formatVnDateInput đổi chuỗi ngày API sang ô nhập; không có → rỗng (không hiện —)", () => {
    expect(formatVnDateInput("2000-02-29")).toBe("29/02/2000");
    expect(formatVnDateInput("1990-12-31")).toBe("31/12/1990");
    expect(formatVnDateInput(null)).toBe("");
    expect(formatVnDateInput("xx")).toBe("");
  });

  it("round-trip không lệch ngày", () => {
    for (const iso of ["2000-02-29", "1990-12-31", "2015-01-01"]) {
      expect(parseVnDateInput(formatVnDateInput(iso))).toBe(iso);
    }
  });

  it.each([
    ["1", "1"],
    ["150", "15/0"],
    ["15032000", "15/03/2000"],
    ["15/03/20001234", "15/03/2000"],
    ["ab15-03", "15/03"],
  ])("maskVnDateInput %j → %j", (raw, masked) => {
    expect(maskVnDateInput(raw)).toBe(masked);
  });
});

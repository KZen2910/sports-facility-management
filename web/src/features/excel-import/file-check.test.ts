import { describe, expect, it } from "vitest";
import { checkFile } from "./file-check";

// excel-import TC-K06: kiểm sớm đuôi và dung lượng trước khi gọi API.
const MIB = 1024 * 1024;

describe("checkFile", () => {
  it.each(["a.xls", "a.csv", "a.xlsm", "a", "xlsx"])("%s → chỉ nhận .xlsx", (name) => {
    expect(checkFile({ name, size: 10 })).toEqual({
      ok: false,
      message: "Chỉ nhận file .xlsx theo mẫu",
    });
  });
  it("đuôi hoa .XLSX và đúng 1 MiB được nhận", () => {
    expect(checkFile({ name: "A.XLSX", size: MIB })).toEqual({ ok: true });
  });
  it("1 MiB + 1 byte quá lớn", () => {
    expect(checkFile({ name: "a.xlsx", size: MIB + 1 })).toEqual({
      ok: false,
      message: "File quá lớn (tối đa 1 MB)",
    });
  });
  it("0 byte → không có dữ liệu", () => {
    expect(checkFile({ name: "a.xlsx", size: 0 })).toEqual({
      ok: false,
      message: "File không có dữ liệu để nhập",
    });
  });
});

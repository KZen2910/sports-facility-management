import { describe, expect, it } from "vitest";
import {
  EXPENSE_MESSAGES,
  allowedMonths,
  amountError,
  buildExpenseFormSchema,
  maxExpenseMonth,
  monthInAllowedRange,
} from "./expenses";

// admin-analytics TC-1250, TC-1249 (AC-05.4, Q12): câu lỗi theo ô và phạm vi tháng
const TODAY = "2026-12-14";
const valid = {
  month: "2026-12",
  venueId: "2",
  category: "ELECTRICITY",
  amount: "4500000",
  note: "Hoá đơn EVN",
};
const errorsOf = (over: Partial<typeof valid>) => {
  const result = buildExpenseFormSchema(TODAY).safeParse({ ...valid, ...over });
  const map: Record<string, string> = {};
  for (const issue of result.error?.issues ?? []) map[String(issue.path[0])] ??= issue.message;
  return map;
};

describe("form chi phí (TC-1250)", () => {
  it("hợp lệ", () => {
    expect(errorsOf({})).toEqual({});
  });
  it("số tiền trống / 0 / quá lớn / phần lẻ", () => {
    expect(errorsOf({ amount: "" }).amount).toBe(EXPENSE_MESSAGES.amountRequired);
    expect(errorsOf({ amount: "0" }).amount).toBe(EXPENSE_MESSAGES.amountRequired);
    expect(errorsOf({ amount: "10000000001" }).amount).toBe(EXPENSE_MESSAGES.amountMax);
    expect(errorsOf({ amount: "10000000000" }).amount).toBeUndefined();
    expect(errorsOf({ amount: "4500.5" }).amount).toBe(EXPENSE_MESSAGES.amountInteger);
    expect(amountError("1")).toBeUndefined();
  });
  it("thiếu cụm / danh mục, tháng sai, ghi chú 201 ký tự, 'Khác' cần ghi chú", () => {
    expect(errorsOf({ venueId: "" }).venueId).toBe("Vui lòng chọn cụm sân");
    expect(errorsOf({ category: "" }).category).toBe("Vui lòng chọn danh mục");
    expect(errorsOf({ month: "2027-02" }).month).toBe("Tháng không hợp lệ");
    expect(errorsOf({ note: "a".repeat(201) }).note).toBe("Ghi chú tối đa 200 ký tự");
    expect(errorsOf({ note: "a".repeat(200) }).note).toBeUndefined();
    expect(errorsOf({ category: "OTHER", note: "   " }).note).toBe(
      "Vui lòng ghi rõ khoản chi ở ghi chú",
    );
    expect(errorsOf({ category: "OTHER", note: "Sửa lưới" }).note).toBeUndefined();
    // T-4: ký tự điều khiển / định dạng bị từ chối; ghi chú chỉ có ký tự vô hình không tính là "có ghi chú"
    const invalid = "Ghi chú chứa ký tự không hợp lệ";
    expect(errorsOf({ note: "Hoá\u200Bđơn" }).note).toBe(invalid);
    expect(errorsOf({ category: "OTHER", note: "\u200B\u200B" }).note).toBe(invalid);
    expect(errorsOf({ note: "a\u0007b" }).note).toBe(invalid);
    expect(errorsOf({ note: "a".repeat(201) + "\u200B" }).note).toBe("Ghi chú tối đa 200 ký tự");
    expect(errorsOf({ note: "Điện tháng 12 😀" }).note).toBeUndefined();
  });
});

describe("phạm vi tháng (TC-1249, Q12)", () => {
  it("từ 01/2000 đến tháng hiện tại + 1", () => {
    expect(maxExpenseMonth(TODAY)).toBe("2027-01");
    expect(maxExpenseMonth("2026-12-31")).toBe("2027-01");
    expect(monthInAllowedRange("2000-01", TODAY)).toBe(true);
    expect(monthInAllowedRange("1999-12", TODAY)).toBe(false);
    expect(monthInAllowedRange("2027-01", TODAY)).toBe(true);
    expect(monthInAllowedRange("2027-02", TODAY)).toBe(false);
    expect(monthInAllowedRange("2026-13", TODAY)).toBe(false);
    const months = allowedMonths(TODAY);
    expect(months[0]).toBe("2027-01");
    expect(months.at(-1)).toBe("2000-01");
    expect(new Set(months).size).toBe(months.length);
  });
});

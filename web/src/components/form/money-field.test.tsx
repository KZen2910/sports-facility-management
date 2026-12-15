// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { MoneyField, digitsOnly, groupDigits, normalizeMoneyInput } from "./money-field";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1251 (design 4.4): ngăn nghìn khi gõ, giá trị là chuỗi chữ số
let latest = "";
function Harness({ initial = "", error }: { initial?: string; error?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <MoneyField
      id="amount"
      label="Số tiền (₫)"
      value={value}
      onChange={(digits) => {
        latest = digits;
        setValue(digits);
      }}
      error={error}
    />
  );
}
const input = () => screen.getByLabelText("Số tiền (₫)") as HTMLInputElement;
afterEach(cleanup);

describe("MoneyField (TC-1251)", () => {
  it("gõ 4500000 hiện 4.500.000; giá trị là chuỗi chữ số", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "4500000" } });
    expect(input().value).toBe("4.500.000");
    expect(latest).toBe("4500000");
  });

  it("dán 4.500.000 ra cùng giá trị; xoá hết về rỗng", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "4.500.000" } });
    expect(latest).toBe("4500000");
    fireEvent.change(input(), { target: { value: "" } });
    expect(latest).toBe("");
    expect(input().value).toBe("");
  });

  it("10000000000 giữ nguyên để API / Zod báo quá giới hạn; cắt ở 12 chữ số; bỏ 0 đứng đầu", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "10000000000" } });
    expect(input().value).toBe("10.000.000.000");
    expect(digitsOnly("1234567890123456")).toBe("123456789012");
    expect(digitsOnly("00045")).toBe("45");
    expect(digitsOnly("0")).toBe("0");
  });

  it.each([
    ["4.500.000", "4500000"],
    ["4,500,000", "4500000"],
    ["4500000", "4500000"],
    [" 4.500.000 ", "4500000"],
    // không đúng mẫu nhóm 3 chữ số: giữ thô để Zod báo lỗi, không lặng lẽ đổi số
    ["4.500.000,50", "4.500.000,50"],
    ["4,500,000.00", "4,500,000.00"],
    ["4500000,50", "4500000,50"],
    ["-500", "-500"],
    ["4.5", "4.5"],
    ["12abc", "12abc"],
  ])("normalizeMoneyInput(%j) = %j", (text, expected) => {
    expect(normalizeMoneyInput(text)).toBe(expected);
  });

  it("chuỗi thô hiện nguyên trong ô và là giá trị gửi lên", () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: "4.500.000,50" } });
    expect(latest).toBe("4.500.000,50");
    expect(input().value).toBe("4.500.000,50");
  });

  it("nhận ref (RHF focus ô lỗi) và disabled", () => {
    const ref = { current: null as HTMLInputElement | null };
    render(
      <MoneyField id="a" label="Số tiền (₫)" value="" onChange={() => {}} ref={ref} disabled />,
    );
    expect(ref.current).toBe(input());
    expect(input().disabled).toBe(true);
  });

  it("groupDigits chuỗi dài hơn Number an toàn", () => {
    expect(groupDigits("123456789012")).toBe("123.456.789.012");
    expect(groupDigits("999")).toBe("999");
  });

  it("inputMode numeric, có label, lỗi gắn aria-describedby; không lỗi axe", async () => {
    const { container } = render(<Harness initial="1000" error="Số tiền phải lớn hơn 0" />);
    expect(input().getAttribute("inputmode")).toBe("numeric");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    const describedBy = input().getAttribute("aria-describedby");
    expect(document.getElementById(describedBy ?? "")?.textContent).toBe("Số tiền phải lớn hơn 0");
    expect(await axeViolations(container)).toEqual([]);
  });
});

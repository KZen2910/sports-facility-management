// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { FilterGroup, type ImportFilter } from "./filter-group";
import { ErrorBanner, RowErrorList } from "./row-error-list";
import { PREVIEW_ERRORS } from "../test-support";

// excel-import TC-K13, K14, K15.
afterEach(cleanup);

describe("TC-K13 băng lỗi và danh sách", () => {
  it("câu băng đỏ, số ít / số nhiều", () => {
    const { rerender } = render(<ErrorBanner errorCount={4} />);
    expect(screen.getByRole("alert").textContent).toBe(
      "Có 4 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file",
    );
    rerender(<ErrorBanner errorCount={1} />);
    expect(screen.getByRole("alert").textContent).toContain("Có 1 dòng lỗi, chưa nhập được");
  });

  it("nhóm theo sheet, sắp theo dòng, dòng nhiều lỗi liệt kê đủ, có đủ vị trí + câu", () => {
    render(<RowErrorList errors={PREVIEW_ERRORS.errors} truncated={0} />);
    expect(screen.getByRole("heading", { name: "Sheet Sân con · 1 dòng" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sheet Bảng giá · 4 dòng" })).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items[2].textContent).toBe(
      "Bảng giá · Dòng 12 · Giá mỗi giờ: Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫",
    );
    expect(items.slice(3, 5).map((i) => i.textContent)).toEqual([
      "Bảng giá · Dòng 15 · Bắt đầu: Giờ phải là mốc 00 hoặc 30 phút",
      "Bảng giá · Dòng 15 · Kết thúc: Giờ kết thúc phải sau giờ bắt đầu",
    ]);
  });
});

describe("TC-K14 và N lỗi khác", () => {
  it("hiện khi có phần dư, không hiện khi 0", () => {
    const { rerender } = render(<RowErrorList errors={PREVIEW_ERRORS.errors} truncated={37} />);
    expect(screen.getByText("và 37 lỗi khác")).toBeTruthy();
    rerender(<RowErrorList errors={PREVIEW_ERRORS.errors} truncated={0} />);
    expect(screen.queryByText(/lỗi khác/)).toBeNull();
  });
});

describe("TC-K15 FilterGroup", () => {
  function Harness() {
    const [value, setValue] = useState<ImportFilter>("all");
    return <FilterGroup value={value} onChange={setValue} />;
  }
  it("radiogroup, mũi tên đổi chọn, roving tabindex", () => {
    render(<Harness />);
    expect(screen.getByRole("radiogroup")).toBeTruthy();
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Tất cả", "Chỉ dòng lỗi", "Chỉ cảnh báo"]);
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    expect(radios[1].getAttribute("tabindex")).toBe("-1");
    fireEvent.keyDown(radios[0], { key: "ArrowRight" });
    expect(screen.getAllByRole("radio")[1].getAttribute("aria-checked")).toBe("true");
    fireEvent.keyDown(screen.getAllByRole("radio")[1], { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getAllByRole("radio")[0], { key: "ArrowLeft" });
    expect(screen.getAllByRole("radio")[2].getAttribute("aria-checked")).toBe("true");
  });
});

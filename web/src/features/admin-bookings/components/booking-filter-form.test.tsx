// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingFilterForm } from "./booking-filter-form";

vi.mock("@/features/venues/api", () => ({
  useVenueList: () => ({ data: undefined, isLoading: false, isError: false }),
  useVenue: () => ({ data: undefined, isLoading: false, isError: false }),
}));

const renderForm = (layout: "sheet" | "inline") =>
  render(
    <BookingFilterForm
      params={{ sort: "start_asc", page: 1 }}
      onApply={() => {}}
      onClear={() => {}}
      layout={layout}
    />,
  );

describe("BookingFilterForm – nút Xoá bộ lọc (ui-polish đợt 5, chủ dự án chọn bỏ)", () => {
  afterEach(cleanup);

  it("khung lọc trên trang không có nút xoá (hàng chip đã có 'Xoá tất cả bộ lọc')", () => {
    renderForm("inline");
    expect(screen.getByRole("button", { name: "Áp dụng" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xoá bộ lọc" })).toBeNull();
  });

  it("ngăn kéo lọc trên điện thoại vẫn giữ nút xoá", () => {
    renderForm("sheet");
    expect(screen.getByRole("button", { name: "Xoá bộ lọc" })).toBeTruthy();
  });
});

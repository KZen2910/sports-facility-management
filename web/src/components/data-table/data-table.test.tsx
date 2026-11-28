// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTableFrame } from "./data-table-frame";
import { DENSITY_STORAGE_KEY, resetDensityForTests, setDensity } from "./density";
import { DensityToggle } from "./density-toggle";
import { PlainHeader, SortHeader } from "./sort-header";

// wave5 2.2 (tiêu đề sắp xếp + aria-sort), 2.3 (Gọn / Thoáng + localStorage lỗi vẫn chạy).

beforeEach(() => {
  window.localStorage.clear();
  resetDensityForTests();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function headerRow(children: React.ReactNode) {
  return (
    <table>
      <thead>
        <tr>{children}</tr>
      </thead>
    </table>
  );
}

describe("SortHeader", () => {
  it("cột đang sắp: aria-sort + mũi tên; nút có aria-label ghép tên cột", () => {
    render(
      headerRow(
        <SortHeader
          label="Giờ chơi"
          direction="ascending"
          actionLabel="sắp xếp sớm trước"
          onSort={() => {}}
        />,
      ),
    );
    const th = screen.getByRole("columnheader", { name: /Giờ chơi/ });
    expect(th.getAttribute("aria-sort")).toBe("ascending");
    expect(th.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Giờ chơi, sắp xếp sớm trước" })).toBeTruthy();
  });

  it("chiều giảm dần → aria-sort descending", () => {
    render(
      headerRow(
        <SortHeader label="Ngày" direction="descending" actionLabel="x" onSort={() => {}} />,
      ),
    );
    expect(screen.getByRole("columnheader").getAttribute("aria-sort")).toBe("descending");
  });

  it("cột chưa sắp: không aria-sort, không mũi tên; bấm gọi onSort", () => {
    const onSort = vi.fn();
    render(headerRow(<SortHeader label="Tên" direction={null} actionLabel="y" onSort={onSort} />));
    const th = screen.getByRole("columnheader");
    expect(th.hasAttribute("aria-sort")).toBe(false);
    expect(th.querySelector("svg")).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    expect(onSort).toHaveBeenCalledTimes(1);
  });

  it("cột không sắp được (PlainHeader) không có nút", () => {
    render(headerRow(<PlainHeader>Trạng thái</PlainHeader>));
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("DensityToggle + DataTableFrame", () => {
  const view = () =>
    render(
      <>
        <DensityToggle />
        <DataTableFrame>
          <table />
        </DataTableFrame>
      </>,
    );

  it("mặc định Thoáng: aria-pressed=false, khung data-density=comfortable", () => {
    view();
    expect(screen.getByRole("button", { name: "Gọn" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("data-table-frame").dataset.density).toBe("comfortable");
  });

  it("bấm → Gọn, lưu localStorage; bấm lại → Thoáng", () => {
    view();
    const button = screen.getByRole("button", { name: "Gọn" });
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("data-table-frame").dataset.density).toBe("compact");
    expect(window.localStorage.getItem(DENSITY_STORAGE_KEY)).toBe("compact");
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("đọc lựa chọn đã lưu khi mở trang", () => {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, "compact");
    view();
    expect(screen.getByRole("button", { name: "Gọn" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("localStorage ném lỗi: vẫn hiển thị và đổi được trong phiên", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    view();
    const button = screen.getByRole("button", { name: "Gọn" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("data-table-frame").dataset.density).toBe("compact");
  });

  it("mọi bảng dùng chung một lựa chọn", () => {
    render(
      <>
        <DataTableFrame>
          <table />
        </DataTableFrame>
        <DataTableFrame>
          <table />
        </DataTableFrame>
      </>,
    );
    act(() => setDensity("compact"));
    const frames = screen.getAllByTestId("data-table-frame");
    expect(frames.map((f) => f.dataset.density)).toEqual(["compact", "compact"]);
  });
});

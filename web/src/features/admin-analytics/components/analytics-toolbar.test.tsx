// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SportItem, VenueListItem } from "@/features/venues/types";
import type { AnalyticsParams } from "../types";
import { AnalyticsToolbar } from "./analytics-toolbar";

// admin-analytics TC-1224, TC-1225, TC-1226, TC-1233 (công tắc so sánh)
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const TODAY = "2026-12-14";
const PARAMS: AnalyticsParams = {
  from: "2026-11-15",
  to: "2026-12-14",
  group: "day",
  venueId: null,
  sportId: null,
  compare: true,
};
const venue = (id: number, name: string, isActive = true) =>
  ({ id, name, isActive }) as VenueListItem;
const sport = (id: number, name: string, isActive = true) => ({ id, name, isActive }) as SportItem;

function setup(over: Partial<React.ComponentProps<typeof AnalyticsToolbar>> = {}) {
  const onChange = vi.fn();
  const onRefresh = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AnalyticsToolbar
        params={PARAMS}
        today={TODAY}
        venues={[
          venue(3, "Cụm Sao Mai"),
          venue(4, "Cụm Hoà Bình", false),
          venue(2, "Cụm Ánh Dương"),
        ]}
        venuesLoading={false}
        venuesError={false}
        sports={[sport(1, "Pickleball"), sport(2, "Cầu lông")]}
        sportsLoading={false}
        sportsError={false}
        updatedText="Cập nhật lúc 10:00"
        refreshing={false}
        onChange={onChange}
        onRefresh={onRefresh}
        {...over}
      />
    </QueryClientProvider>,
  );
  return { onChange, onRefresh };
}

afterEach(cleanup);

describe("ô Kỳ và Xem theo (TC-1224)", () => {
  it("đủ 8 lựa chọn; khớp kỳ nhanh thì hiện tên, chọn kỳ khác tự đặt độ chia", () => {
    const { onChange } = setup();
    const select = screen.getByLabelText("Kỳ") as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      "7 ngày gần nhất",
      "30 ngày gần nhất",
      "Tuần này",
      "Tuần trước",
      "Tháng này",
      "Tháng trước",
      "Năm nay",
      "Tuỳ chọn",
    ]);
    expect(select.value).toBe("last30");
    fireEvent.change(select, { target: { value: "thisYear" } });
    expect(onChange).toHaveBeenCalledWith({ from: "2026-01-01", to: "2026-12-31", group: "month" });
    fireEvent.change(select, { target: { value: "lastWeek" } });
    expect(onChange).toHaveBeenLastCalledWith({
      from: "2026-12-07",
      to: "2026-12-13",
      group: "day",
    });
  });

  it("khoảng không khớp kỳ nhanh → 'Tuỳ chọn' kèm hai ô ngày", () => {
    setup({ params: { ...PARAMS, from: "2026-11-02", to: "2026-11-20" } });
    expect((screen.getByLabelText("Kỳ") as HTMLSelectElement).value).toBe("custom");
    expect((screen.getByLabelText("Từ ngày") as HTMLInputElement).value).toBe("02/11/2026");
    expect((screen.getByLabelText("Đến ngày") as HTMLInputElement).value).toBe("20/11/2026");
  });

  it("người dùng đổi lại độ chia trong giới hạn", () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Tuần" }));
    expect(onChange).toHaveBeenCalledWith({ group: "week" });
    expect(screen.getByRole("button", { name: "Ngày" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("kiểm khoảng ngày, không gọi API (TC-1225)", () => {
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const custom = { ...PARAMS, from: "2026-11-02", to: "2026-11-20" };

  it("Đến ngày < Từ ngày: báo câu lỗi, không onChange", () => {
    const { onChange } = setup({ params: custom });
    type("Đến ngày", "01/11/2026");
    expect(screen.getByText("Ngày kết thúc phải từ ngày bắt đầu trở đi")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("khoảng 367 ngày và ngày ngoài 2000–2099", () => {
    const { onChange } = setup({ params: custom });
    type("Đến ngày", "02/01/2027"); // 02/11/2026 → 02/01/2027: hợp lệ
    onChange.mockClear();
    type("Từ ngày", "01/01/2026"); // 367 ngày
    expect(screen.getByText("Chỉ xem tối đa 366 ngày một lần")).toBeTruthy();
    type("Từ ngày", "31/12/1999");
    expect(screen.getByText("Ngày không hợp lệ")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("hợp lệ thì onChange; giữ Ngày nếu ≤ 92 ngày, tự đổi nếu dài hơn", () => {
    const { onChange } = setup({ params: custom });
    type("Đến ngày", "30/11/2026");
    expect(onChange).toHaveBeenCalledWith({ from: "2026-11-02", to: "2026-11-30", group: "day" });
    type("Đến ngày", "30/12/2026"); // 59 ngày → Ngày vẫn hợp lệ
    type("Từ ngày", "01/06/2026");
    expect(onChange).toHaveBeenLastCalledWith({
      from: "2026-06-01",
      to: "2026-12-30",
      group: "month",
    });
  });

  it("kỳ 93 ngày: nút Ngày bị khoá kèm gợi ý; đúng 92 ngày thì không khoá", () => {
    const { unmount } = (() => {
      setup({ params: { ...PARAMS, from: "2026-09-13", to: "2026-12-14" } });
      return { unmount: cleanup };
    })();
    const day = screen.getByRole("button", { name: "Ngày" }) as HTMLButtonElement;
    expect(day.disabled).toBe(true);
    expect(screen.getByText("Khoảng dài hơn 92 ngày, hãy xem theo tuần hoặc tháng")).toBeTruthy();
    expect(day.getAttribute("aria-describedby")).toBeTruthy();
    unmount();
    setup({ params: { ...PARAMS, from: "2026-09-14", to: "2026-12-14", group: "week" } });
    expect((screen.getByRole("button", { name: "Ngày" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(screen.queryByText(/Khoảng dài hơn 92 ngày/)).toBeNull();
  });
});

describe("ô ngày giữ focus khi URL đổi (N4)", () => {
  // Giống trang thật: onChange ghi lên "URL" (state) rồi toolbar nhận from / to mới
  function Stateful() {
    const [params, setParams] = useState<AnalyticsParams>({
      ...PARAMS,
      from: "2026-11-02",
      to: "2026-11-20",
    });
    return (
      <QueryClientProvider client={new QueryClient()}>
        <AnalyticsToolbar
          params={params}
          today={TODAY}
          venues={[]}
          venuesLoading={false}
          venuesError={false}
          sports={[]}
          sportsLoading={false}
          sportsError={false}
          updatedText="Cập nhật lúc 10:00"
          refreshing={false}
          onChange={(patch) => setParams((p) => ({ ...p, ...patch }))}
          onRefresh={vi.fn()}
        />
      </QueryClientProvider>
    );
  }

  it("gõ xong ngày hợp lệ (đổi URL): ô vẫn là phần tử đang focus, không về <body>", () => {
    render(<Stateful />);
    const from = screen.getByLabelText("Từ ngày") as HTMLInputElement;
    from.focus();
    fireEvent.change(from, { target: { value: "05/11/2026" } });
    expect(screen.getByLabelText("Từ ngày")).toBe(from); // không gắn lại phần tử
    expect(document.activeElement).toBe(from);
    expect(from.value).toBe("05/11/2026");
  });
});

describe("cụm, môn, so sánh (TC-1226, TC-1233)", () => {
  it("cụm đang hoạt động trước, cụm ngừng sau kèm nhãn; chọn cụm và môn", () => {
    const { onChange } = setup();
    const select = screen.getAllByLabelText("Cụm sân")[0] as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      "Tất cả cụm sân",
      "Cụm Ánh Dương",
      "Cụm Sao Mai",
      "Cụm Hoà Bình (Ngừng hoạt động)",
    ]);
    fireEvent.change(select, { target: { value: "3" } });
    expect(onChange).toHaveBeenCalledWith({ venueId: 3 });
    const sports = screen.getAllByLabelText("Môn")[0] as HTMLSelectElement;
    fireEvent.change(sports, { target: { value: "2" } });
    expect(onChange).toHaveBeenLastCalledWith({ sportId: 2 });
    fireEvent.change(select, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith({ venueId: null });
  });

  it("danh sách cụm / môn lỗi → chỉ còn 'Tất cả' và chữ báo lỗi nhỏ", () => {
    setup({ venues: undefined, venuesError: true, sports: undefined, sportsError: true });
    const select = screen.getAllByLabelText("Cụm sân")[0] as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(["Tất cả cụm sân"]);
    expect(screen.getAllByText("Không tải được danh sách cụm").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Không tải được danh sách môn").length).toBeGreaterThan(0);
  });

  it("cụm trên URL ngoài danh sách 50 cụm → mục 'Cụm #id'", () => {
    setup({ params: { ...PARAMS, venueId: 99 } });
    const select = screen.getAllByLabelText("Cụm sân")[0] as HTMLSelectElement;
    expect([...select.options].some((o) => o.text === "Cụm #99")).toBe(true);
  });

  it("công tắc 'So với kỳ trước' đổi compare", () => {
    const { onChange } = setup();
    const toggle = screen.getAllByRole("switch", { name: "So với kỳ trước" })[0];
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith({ compare: false });
  });
});

describe("Làm mới và cập nhật lúc (AC-02.8)", () => {
  it("nút aria-label, khoá khi đang tải; hiện 'Cập nhật lúc'", () => {
    const { onRefresh } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Làm mới số liệu" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Cập nhật lúc 10:00")).toBeTruthy();
    cleanup();
    setup({ refreshing: true, updatedText: null });
    expect(
      (screen.getByRole("button", { name: "Làm mới số liệu" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("updated-skeleton")).toBeTruthy();
  });

  it("dưới 1024px có nút Bộ lọc mở Sheet chứa cụm / môn / so sánh", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Bộ lọc" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Cụm sân")).toBeTruthy();
    expect(within(dialog).getByLabelText("Môn")).toBeTruthy();
    expect(within(dialog).getByRole("switch", { name: "So với kỳ trước" })).toBeTruthy();
  });
});

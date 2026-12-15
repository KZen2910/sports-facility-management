// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicCourt } from "../types";
import { CourtSelectionProvider, useCourtSelection } from "./court-selection";
import { PriceTable } from "./price-table";

// ui-polish-2 FE-4. TC-532 (noel-nang-cao AC-04.1, đổi có chủ đích theo Q6 / TQ-8): nhãn "Cao điểm" là chữ
// thật `data-price-tier="peak"` hiện quanh năm; hàng giá có câu đọc liền mạch cho trình đọc màn hình.

afterEach(cleanup);

const court: PublicCourt = {
  id: 5,
  name: "Sân 1",
  sport: { id: 2, name: "Pickleball" },
  fromPrice: "120000",
  priceTable: [
    {
      days: [1, 2, 3, 4, 5],
      slots: [
        { startTime: "06:00", endTime: "17:00", pricePerHour: "120000" },
        { startTime: "17:00", endTime: "22:00", pricePerHour: "200000" },
      ],
    },
    {
      days: [6, 0],
      slots: [{ startTime: "06:00", endTime: "22:00", pricePerHour: "180000" }],
    },
    { days: [3], slots: [] },
  ],
};
const court2: PublicCourt = {
  id: 6,
  name: "Sân 2",
  sport: { id: 3, name: "Cầu lông" },
  fromPrice: null,
  priceTable: [],
};

function Probe() {
  const { selectedId, select } = useCourtSelection();
  return (
    <button type="button" onClick={() => select(6)}>
      probe {selectedId}
    </button>
  );
}

function setup(courts: PublicCourt[] = [court]) {
  return render(
    <CourtSelectionProvider initialId={courts[0].id}>
      <PriceTable courts={courts} />
      <Probe />
    </CourtSelectionProvider>,
  );
}

describe("PriceTable (ui-polish-2)", () => {
  it("TC-532 nhãn Cao điểm + Giá tốt là chữ thật data-price-tier, đúng hàng", () => {
    const { container } = setup();
    const peak = container.querySelector('[data-price-tier="peak"]') as HTMLElement;
    const value = container.querySelector('[data-price-tier="value"]') as HTMLElement;
    expect(peak.textContent).toBe("Cao điểm");
    expect(value.textContent).toBe("Giá tốt");
    expect(peak.closest("li")?.textContent).toContain("17:00 – 22:00");
    expect(value.closest("li")?.textContent).toContain("06:00 – 17:00");
    expect(container.querySelectorAll("[data-season-part]")).toHaveLength(0);
  });

  it("nhóm một khung giờ (cuối tuần) không có nhãn", () => {
    setup();
    const weekend = screen.getByRole("heading", { name: "Thứ 7, Chủ nhật" }).closest("article");
    expect(weekend?.querySelector("[data-price-tier]")).toBeNull();
  });

  it("một section, h2 theo sân đang chọn, mỗi nhóm một h3, giữ móc tour / season", () => {
    const { container } = setup();
    expect(container.querySelectorAll("section")).toHaveLength(1);
    const section = container.querySelector("section") as HTMLElement;
    expect(section.id).toBe("bang-gia");
    expect(section.getAttribute("data-tour")).toBe("venue-price-table");
    expect(section.hasAttribute("data-reveal")).toBe(true);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "Bảng giá · Sân 1 · Pickleball",
    );
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
    const frame = container.querySelector('[data-season-slot="price-table"]') as HTMLElement;
    expect(frame.className).toContain("relative");
    expect(frame.className).toContain("rounded-2xl");
  });

  it("mỗi hàng có câu đọc liền mạch, phần nhìn thấy aria-hidden", () => {
    const { container } = setup();
    expect(screen.getByText("06:00 đến 17:00, 120.000 đồng một giờ, Giá tốt")).toBeTruthy();
    expect(screen.getByText("17:00 đến 22:00, 200.000 đồng một giờ, Cao điểm")).toBeTruthy();
    expect(screen.getByText("06:00 đến 22:00, 180.000 đồng một giờ")).toBeTruthy();
    const visible = container.querySelectorAll('li > div[aria-hidden="true"]');
    expect(visible).toHaveLength(3);
    expect(visible[0].textContent).toContain("120.000");
    expect(visible[0].querySelector(".text-lg")).not.toBeNull();
  });

  it("nhóm không có khung → 'Chưa nhận đặt'", () => {
    setup();
    expect(screen.getByText("Chưa nhận đặt")).toBeTruthy();
  });

  it("1 sân: không có bộ chọn sân", () => {
    setup();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("2 sân: bảng của MỌI sân có trong DOM, sân không chọn bị hidden; bộ chọn nằm ngoài khối ẩn", () => {
    setup([court, court2]);
    const groups = document.querySelectorAll('[role="group"][aria-label^="Bảng giá"]');
    expect(groups).toHaveLength(2);
    expect((groups[0] as HTMLElement).hidden).toBe(false);
    expect((groups[1] as HTMLElement).hidden).toBe(true);
    const picker = screen.getByRole("radiogroup", { name: "Chọn sân xem bảng giá" });
    expect(picker.closest("[hidden]")).toBeNull();
    expect(within(picker).getAllByRole("radio")).toHaveLength(2);
    // sân 2 không có bảng giá: câu rỗng nằm trong HTML
    expect(screen.getByText("Sân này chưa có bảng giá", { selector: "p" })).toBeTruthy();
  });

  it("bộ chọn đồng bộ với context hai chiều", () => {
    setup([court, court2]);
    fireEvent.click(screen.getByRole("radio", { name: "Sân 2 · Cầu lông" }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "Bảng giá · Sân 2 · Cầu lông",
    );
    expect(
      screen.getByRole("radio", { name: "Sân 2 · Cầu lông" }).getAttribute("aria-checked"),
    ).toBe("true");
    act(() => screen.getByRole("button", { name: "probe 6" }).click());
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Sân 2");
  });

  it("context chọn sân không có trong danh sách → về sân đầu", () => {
    render(
      <CourtSelectionProvider initialId={999}>
        <PriceTable courts={[court, court2]} />
      </CourtSelectionProvider>,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Sân 1");
  });

  it("chỉ mờ dần sau khi ĐỔI sân, không phát khi vào trang", () => {
    setup([court, court2]);
    const frames = () =>
      [...document.querySelectorAll('[data-season-slot="price-table"]')] as HTMLElement[];
    expect(frames().every((f) => !f.className.includes("page-in"))).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Sân 2 · Cầu lông" }));
    expect(frames().every((f) => f.className.includes("motion-safe:animate-[page-in_200ms"))).toBe(
      true,
    );
  });

  it("phím ← → trên bộ chọn đổi sân", () => {
    setup([court, court2]);
    const first = screen.getByRole("radio", { name: "Sân 1 · Pickleball" });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(
      screen.getByRole("radio", { name: "Sân 2 · Cầu lông" }).getAttribute("aria-checked"),
    ).toBe("true");
  });
});

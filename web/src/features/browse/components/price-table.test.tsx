// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicCourt } from "../types";
import { CourtSelectionProvider } from "./court-selection";
import { PriceTable } from "./price-table";

// TC-532 (noel-nang-cao AC-04.1): nhãn "Cao điểm" là chữ thật của mùa Noel đúng hàng cao điểm; bảng giá
// giữ nguyên giá, thứ tự khung giờ.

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
    { days: [], slots: [] },
  ],
};

function setup() {
  return render(
    <CourtSelectionProvider initialId={5}>
      <PriceTable courts={[court]} />
    </CourtSelectionProvider>,
  );
}

describe("PriceTable (noel-nang-cao)", () => {
  it("TC-532 nhãn Cao điểm đúng hàng 17:00 – 22:00, là chữ thật có data-season-part=noel", () => {
    const { container } = setup();
    const labels = screen.getAllByText("Cao điểm");
    expect(labels).toHaveLength(1);
    expect(labels[0].getAttribute("data-season-part")).toBe("noel");
    const row = labels[0].closest("li") as HTMLElement;
    expect(row.textContent).toContain("17:00 – 22:00");
    expect(row.textContent).toContain("200.000");
    expect(container.querySelectorAll('[data-season-part="noel"]')).toHaveLength(1);
  });

  it("TC-532 khung bảng giá có data-season-slot=price-table + relative; giá và thứ tự không đổi", () => {
    const { container } = setup();
    const frame = container.querySelector('[data-season-slot="price-table"]') as HTMLElement;
    expect(frame.className).toContain("relative");
    expect(frame.className).toContain("rounded-xl");
    const rows = within(frame)
      .getAllByRole("listitem")
      .map((li) => li.textContent?.replace(/\s+/g, " ").replace("Cao điểm", ""));
    expect(rows).toEqual([
      expect.stringMatching(/^06:00 – 17:00120\.000.*₫\/giờ$/),
      expect.stringMatching(/^17:00 – 22:00200\.000.*₫\/giờ$/),
      expect.stringMatching(/^06:00 – 22:00180\.000.*₫\/giờ$/),
    ]);
    expect(frame.querySelector(".tabular-nums")).not.toBeNull();
  });

  it("nhóm một khung giờ (cuối tuần) không có nhãn Cao điểm", () => {
    setup();
    const weekend = screen.getByText("Thứ 7, Chủ nhật").parentElement as HTMLElement;
    expect(within(weekend).queryByText("Cao điểm")).toBeNull();
  });
});

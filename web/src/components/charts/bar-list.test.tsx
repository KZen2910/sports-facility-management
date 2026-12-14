// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "@/test/axe";
import { BarList, type BarListItem } from "./bar-list";

// axe-core chạy chậm khi máy đang tải (vitest chạy song song): nới thời hạn mỗi test
vi.setConfig({ testTimeout: 30_000 });

// admin-analytics TC-1239 (AC-02.2): chữ thật cho tiền và %, thanh màu aria-hidden
const ITEMS: BarListItem[] = [
  { key: "a", label: "Sao Mai", valueText: "7.000.000 ₫", percentText: "70%", percent: 70 },
  {
    key: "b",
    label: "Hoà Bình",
    hint: "Ngừng",
    valueText: "2.000.000 ₫",
    percentText: "20%",
    percent: 20,
  },
  {
    key: "other",
    label: "Khác",
    hint: "4 sân gộp",
    valueText: "1.000.000 ₫",
    percentText: "10%",
    percent: 10,
    tone: "other",
  },
];

afterEach(cleanup);

describe("BarList (TC-1239)", () => {
  it("mỗi dòng có nhãn, tiền và % là chữ thật; thanh màu aria-hidden", () => {
    const { container } = render(<BarList items={ITEMS} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("7.000.000 ₫")).toBeTruthy();
    expect(screen.getByText("70%")).toBeTruthy();
    expect(screen.getByText("4 sân gộp")).toBeTruthy();
    const bars = container.querySelectorAll('[aria-hidden="true"]');
    expect(bars).toHaveLength(3);
    expect((bars[0].firstElementChild as HTMLElement).style.width).toBe("70%");
  });

  it("kẹp chiều dài thanh trong 0..100", () => {
    const { container } = render(
      <BarList
        items={[
          { key: "x", label: "X", valueText: "1", percent: 250 },
          { key: "y", label: "Y", valueText: "0", percent: Number.NaN },
        ]}
      />,
    );
    const widths = [...container.querySelectorAll<HTMLElement>('[aria-hidden="true"] > div')].map(
      (e) => e.style.width,
    );
    expect(widths).toEqual(["100%", "0%"]);
  });

  it("không lỗi axe", async () => {
    const { container } = render(<BarList items={ITEMS} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

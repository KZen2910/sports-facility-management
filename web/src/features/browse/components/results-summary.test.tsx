import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { VenueListResponse } from "../types";
import { ResultsSummary, TRUNCATED_NOTE } from "./results-summary";

// TH-3 (design 2.4): meta.truncated = true → câu "Kết quả có thể chưa đầy đủ…".

const meta = (over: Partial<VenueListResponse["meta"]> = {}): VenueListResponse["meta"] => ({
  page: 1,
  pageSize: 12,
  total: 3,
  totalPages: 1,
  availableSlot: null,
  truncated: false,
  ...over,
});

describe("ResultsSummary", () => {
  it("truncated true → có câu thu hẹp bộ lọc", () => {
    const html = renderToStaticMarkup(<ResultsSummary meta={meta({ truncated: true })} />);
    expect(html).toContain(TRUNCATED_NOTE);
    expect(TRUNCATED_NOTE).toMatch(/^Kết quả có thể chưa đầy đủ, hãy thu hẹp bộ lọc/);
  });

  it("truncated false → không có câu, vẫn có số kết quả và khung giờ", () => {
    const html = renderToStaticMarkup(
      <ResultsSummary
        meta={meta({
          total: 14,
          totalPages: 2,
          availableSlot: { date: "2026-11-12", start: "18:00", end: "19:00" },
        })}
      />,
    );
    expect(html).not.toContain("chưa đầy đủ");
    expect(html).toContain("14 cụm sân · Trang 1/2");
    expect(html).toContain("Còn trống 18:00 – 19:00, 12/11/2026");
  });
});

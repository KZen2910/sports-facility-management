// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { booking } from "@/features/staff-schedule/fixtures";
import type { VerifiedBooking } from "../types";

vi.mock("./check-in-success.css", () => ({}));
import { CheckInSuccess } from "./check-in-success";

// ui-polish-2 TC-1351, TC-1352 (AC-04.1, AC-04.7, BR-06)

afterEach(cleanup);

const verified: VerifiedBooking = {
  ...booking({ id: 123, startTime: "18:00", endTime: "19:00" }),
  court: { id: 5, name: "Sân 1" },
  venue: { slug: "sao-mai", name: "CLB Sao Mai" },
};

describe("CheckInSuccess", () => {
  it("TC-1351 tiêu đề 'Đã check-in' + dòng khách · sân · giờ; trang trí aria-hidden, không nhận chuột", () => {
    const { container } = render(<CheckInSuccess booking={verified} />);
    expect(screen.getByRole("heading", { name: "Đã check-in" })).toBeTruthy();
    expect(screen.getByText("Nguyễn Văn An · Sân 1 · 18:00 – 19:00")).toBeTruthy();
    const deco = container.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(deco.className).toContain("pointer-events-none");
    for (const cls of [".checkin-ring", ".checkin-disc", ".checkin-tick"]) {
      expect(deco.querySelector(cls), cls).not.toBeNull();
    }
  });

  it("TC-1351 đổi key thì mount lại (phát lại hiệu ứng)", () => {
    const { container, rerender } = render(<CheckInSuccess key={1} booking={verified} />);
    const first = container.querySelector(".checkin-disc");
    rerender(<CheckInSuccess key={1} booking={verified} />);
    expect(container.querySelector(".checkin-disc")).toBe(first);
    rerender(<CheckInSuccess key={2} booking={verified} />);
    expect(container.querySelector(".checkin-disc")).not.toBe(first);
  });
});

describe("CheckInSuccess móc Tết (tet-theme TC-1609)", () => {
  it("câu chúc là chữ thật aria-hidden part=tet; khung scan-success; không có role / live region", () => {
    const { container } = render(<CheckInSuccess booking={verified} />);
    const wish = screen.getByText("Chúc khách năm mới vui khoẻ");
    expect(wish.getAttribute("aria-hidden")).toBe("true");
    expect(wish.getAttribute("data-season-part")).toBe("tet");
    expect(container.querySelector('[data-season-frame="scan-success"]')).not.toBeNull();
    expect(container.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull();
    expect(screen.queryByRole("heading", { name: /Chúc khách/ })).toBeNull();
  });
});

describe("check-in-success.css (TC-1352)", () => {
  const css = readFileSync(join(__dirname, "check-in-success.css"), "utf8");
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const media = /@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*)\n\}\s*$/.exec(
    withoutComments,
  );

  it("@keyframes và animation chỉ nằm trong @media (prefers-reduced-motion: no-preference)", () => {
    expect(media).not.toBeNull();
    const outside = withoutComments.replace(media![0], "");
    expect(outside).not.toContain("@keyframes");
    expect(outside).not.toContain("animation");
    expect(media![1]).toContain("@keyframes checkin-ring");
  });

  it("tổng ≤ 850 ms, không lặp, chỉ opacity / scale / stroke-dashoffset", () => {
    const ms = (m: RegExpMatchArray) => Number(m[1]);
    const ends = [...media![1].matchAll(/animation: [\w-]+ (\d+)ms [\w-]+(?: (\d+)ms)?/g)].map(
      (m) => ms(m) + (m[2] ? Number(m[2]) : 0),
    );
    expect(ends.length).toBe(3);
    expect(Math.max(...ends)).toBeLessThanOrEqual(850);
    expect(css).not.toContain("infinite");
    const props = [...media![1].matchAll(/^\s{6}([\w-]+):/gm)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(["scale", "opacity", "stroke-dashoffset"]));
    expect(withoutComments).not.toMatch(/transform|translate|rotate/);
  });

  it("ngoài media: dấu tích dashoffset 0, vòng lan opacity 0 (không vòng khi giảm chuyển động)", () => {
    expect(/\.checkin-tick \{[^}]*stroke-dashoffset: 0/.test(withoutComments)).toBe(true);
    expect(/\.checkin-ring \{[^}]*opacity: 0;/.test(withoutComments)).toBe(true);
  });
});

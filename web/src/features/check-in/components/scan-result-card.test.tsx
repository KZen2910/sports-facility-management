// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { booking } from "@/features/staff-schedule/fixtures";
import { SCAN_OUTCOME_VIEW, scanOutcomeOfBooking } from "../scan-outcome";
import type { VerifiedBooking } from "../types";

vi.mock("./check-in-success.css", () => ({}));
import { ScanResultCard } from "./scan-result-card";

// ui-polish-2 TC-1343 (AC-05.1, AC-05.4): dải đầu thẻ theo tông; chưa tới giờ / kết thúc vẫn "Mã hợp lệ"

afterEach(cleanup);

const verified = (overrides = {}): VerifiedBooking => ({
  ...booking(overrides),
  court: { id: 5, name: "Sân 1" },
  venue: { slug: "sao-mai", name: "CLB Sao Mai" },
});
const at = (iso: string) => Date.parse(iso);
const render_ = (b: VerifiedBooking, now: number, celebration: number | null = null) =>
  render(
    <ScanResultCard
      booking={b}
      serverNow={now}
      pending={false}
      error={null}
      onCheckIn={vi.fn()}
      outcome={
        celebration === null
          ? scanOutcomeOfBooking(b.status)
          : { ...SCAN_OUTCOME_VIEW.success, kind: "success" }
      }
      celebration={celebration}
    />,
  );

describe("ScanResultCard", () => {
  it("TC-1343 trong giờ: dải 'Mã hợp lệ' xanh dương + nút Check-in bấm được", () => {
    render_(verified(), at("2026-11-19T10:45:00.000Z"));
    expect(document.querySelector("[data-scan-kind='valid']")?.textContent).toContain("Mã hợp lệ");
    expect(document.querySelector("[data-scan-tone='info']")).not.toBeNull();
    expect((screen.getByRole("button", { name: "Check-in" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("TC-1343 chưa tới giờ: vẫn 'Mã hợp lệ', nút khoá, có Clock aria-hidden", () => {
    render_(verified(), at("2026-11-19T09:00:00.000Z"));
    expect(document.querySelector("[data-scan-kind='valid']")).not.toBeNull();
    expect((screen.getByRole("button", { name: "Check-in" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    const hint = screen.getByText("Mở check-in lúc 17:30");
    expect(hint.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("TC-1343 đã kết thúc: vẫn 'Mã hợp lệ', 'Đơn đã kết thúc' kèm Clock, không nút Check-in", () => {
    render_(verified(), at("2026-11-19T14:00:00.000Z"));
    expect(document.querySelector("[data-scan-kind='valid']")).not.toBeNull();
    const note = screen.getByText("Đơn đã kết thúc");
    expect(note.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Check-in" })).toBeNull();
  });

  it("đã dùng: dải 'Mã đã dùng' + 'Đơn này đã check-in lúc 17:46'", () => {
    render_(
      verified({ status: "CHECKED_IN", checkedInAt: "2026-11-19T10:46:00.000Z" }),
      at("2026-11-19T10:50:00.000Z"),
    );
    expect(screen.getByText("Mã đã dùng")).toBeTruthy();
    expect(screen.getByText("Đơn này đã check-in lúc 17:46")).toBeTruthy();
  });

  it("thành công: thay dải bằng hiệu ứng 'Đã check-in', không còn dải 'Mã hợp lệ'", () => {
    render_(
      verified({ status: "CHECKED_IN", checkedInAt: "2026-11-19T10:46:00.000Z" }),
      at("2026-11-19T10:46:30.000Z"),
      1,
    );
    expect(screen.getByRole("heading", { name: "Đã check-in" })).toBeTruthy();
    expect(document.querySelector("[data-scan-kind]")).toBeNull();
  });
});

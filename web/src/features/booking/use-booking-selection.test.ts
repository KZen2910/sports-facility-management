import { describe, expect, it } from "vitest";
import type { Availability, Cell } from "@/features/browse/types";
import type { BookingSelection } from "./types";
import { deriveSelection } from "./use-booking-selection";

// Chuẩn hoá lựa chọn theo lưới (design booking 4.1) – phần thuần của useBookingSelection.

const sport = { id: 2, name: "Pickleball" };
const COURTS = [
  { id: 5, name: "Sân 1", sport },
  { id: 6, name: "Sân 2", sport },
];

/** 17:00–20:00, ô ghi đè theo `booked`. */
function cells(booked: string[] = []): Cell[] {
  return ["17:00", "17:30", "18:00", "18:30", "19:00", "19:30"].map((start) => ({
    start,
    status: booked.includes(start) ? "BOOKED" : "AVAILABLE",
  }));
}

const grid = (courts: Array<{ id: number; cells: Cell[] }>): Availability => ({
  date: "2026-11-13",
  slotMinutes: 30,
  openTime: "17:00",
  closeTime: "20:00",
  generatedAt: "2026-11-13T00:00:00.000Z",
  courts: courts.map((c) => ({ ...c, name: `Sân ${c.id}`, sportId: 2 })),
});

const sel = (patch: Partial<BookingSelection> = {}): BookingSelection => ({
  courtId: 5,
  date: "2026-11-13",
  start: "18:00",
  duration: 120,
  mode: "once",
  weeks: 4,
  ...patch,
});

describe("deriveSelection", () => {
  it("lưới chưa tải → chưa xác nhận giờ (start null), giữ thời lượng thô", () => {
    const d = deriveSelection(sel(), COURTS, null, undefined);
    expect(d.court?.id).toBe(5);
    expect(d.start).toBeNull();
    expect(d.duration).toBe(120);
  });

  it("giờ chọn được, thời lượng quá dài → hạ về mức lớn nhất còn hợp lệ", () => {
    const d = deriveSelection(sel(), COURTS, grid([{ id: 5, cells: cells(["19:00"]) }]), undefined);
    expect(d.start).toBe("18:00");
    expect(d.duration).toBe(60);
  });

  it("giờ đã bị đặt → bỏ giờ", () => {
    const d = deriveSelection(sel(), COURTS, grid([{ id: 5, cells: cells(["18:00"]) }]), undefined);
    expect(d.start).toBeNull();
  });

  it("sân không còn trong lưới (tạm ngừng) → ẩn khỏi danh sách, bỏ chọn sân", () => {
    const d = deriveSelection(sel(), COURTS, grid([{ id: 6, cells: cells() }]), undefined);
    expect(d.courts.map((c) => c.id)).toEqual([6]);
    expect(d.court).toBeNull();
    expect(d.start).toBeNull();
  });

  it("đổi ngày: hiện mờ lưới cũ (placeholder) trong lúc chờ lưới mới", () => {
    const old = grid([{ id: 5, cells: cells(["17:00"]) }]);
    const d = deriveSelection(sel(), COURTS, null, old);
    expect(d.options).toEqual([]);
    expect(d.shownOptions.find((o) => o.start === "17:00")?.selectable).toBe(false);
  });
});

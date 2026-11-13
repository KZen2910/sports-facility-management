import { afterAll, describe, expect, it } from "vitest";
import type { Cell, CellStatus } from "@/features/browse/types";
import { durationOptions, fitDuration, slotView, startOptions, toInstantRange } from "./options";

// booking TC-122, TC-123 (design 4.2).

/** Lưới từ giờ mở → giờ đóng, mọi ô Trống trừ các ô ghi đè. */
function grid(open: string, close: string, overrides: Record<string, CellStatus> = {}): Cell[] {
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const cells: Cell[] = [];
  for (let t = toMin(open); t < toMin(close); t += 30) {
    const start = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    cells.push({ start, status: overrides[start] ?? "AVAILABLE" });
  }
  return cells;
}

const find = (cells: Cell[], start: string) => startOptions(cells).find((o) => o.start === start);
const selectable = (cells: Cell[], start: string | null) =>
  durationOptions(cells, start)
    .filter((o) => o.selectable)
    .map((o) => o.minutes);

describe("startOptions [Q-QA-07]", () => {
  // Cụm A 06:00–23:00, 18:30 Đã đặt, 08:00 Đã qua, 11:00 Nghỉ
  const cells = grid("06:00", "23:00", {
    "18:30": "BOOKED",
    "08:00": "PAST",
    "11:00": "UNAVAILABLE",
  });

  it("22:30 (chạm giờ đóng cửa) → TOO_SHORT; 22:00 chọn được", () => {
    expect(find(cells, "22:30")).toEqual({
      start: "22:30",
      selectable: false,
      reason: "TOO_SHORT",
    });
    expect(find(cells, "22:00")).toEqual({ start: "22:00", selectable: true });
  });

  it("18:00 Trống nhưng 18:30 Đã đặt → TOO_SHORT", () => {
    expect(find(cells, "18:00")?.reason).toBe("TOO_SHORT");
  });

  it("ô tự không Trống → lý do của chính ô", () => {
    expect(find(cells, "18:30")?.reason).toBe("BOOKED");
    expect(find(cells, "08:00")?.reason).toBe("PAST");
    expect(find(cells, "11:00")?.reason).toBe("UNAVAILABLE");
    expect(find(cells, "10:30")?.reason).toBe("TOO_SHORT");
  });
});

describe("durationOptions", () => {
  const cells = grid("06:00", "23:00", { "18:30": "BOOKED" });

  it("từ 16:00 khi 18:30 Đã đặt: 60–150", () => {
    expect(selectable(cells, "16:00")).toEqual([60, 90, 120, 150]);
  });

  it("từ 22:00: chỉ 60; từ 21:00: 60–120", () => {
    expect(selectable(cells, "22:00")).toEqual([60]);
    expect(selectable(cells, "21:00")).toEqual([60, 90, 120]);
  });

  it("cụm mở tới 24:00, từ 23:00: chỉ 60", () => {
    expect(selectable(grid("06:00", "24:00"), "23:00")).toEqual([60]);
  });

  it("giờ lạ / chưa chọn: mọi thời lượng khoá", () => {
    expect(selectable(cells, "05:00")).toEqual([]);
    expect(selectable(cells, null)).toEqual([]);
  });

  it("fitDuration hạ về mức lớn nhất còn hợp lệ", () => {
    expect(fitDuration(durationOptions(grid("06:00", "23:00"), "21:00"), 240)).toBe(120);
    expect(fitDuration(durationOptions(cells, "16:00"), 120)).toBe(120);
    expect(fitDuration(durationOptions(cells, null), 120)).toBe(60);
  });
});

describe("slotView [UI-1]", () => {
  const cells = grid("16:00", "23:00", { "21:00": "BOOKED" });
  const options = startOptions(cells);
  const view = (start: string, sel: { start: string; minutes: number } | null) =>
    slotView(
      options.find((o) => o.start === start)!,
      sel,
    );

  it("ô đầu Đã chọn, ô sau trong khoảng (kể cả ô gốc < 1 giờ)", () => {
    const sel = { start: "18:00", minutes: 120 };
    expect(view("18:00", sel)).toBe("selected");
    expect(view("18:30", sel)).toBe("in-range");
    expect(view("19:30", sel)).toBe("in-range");
    expect(view("20:00", sel)).toBe("available");
    expect(view("20:30", { start: "20:00", minutes: 60 })).toBe("in-range");
  });

  it("không chọn: theo lưới", () => {
    expect(view("20:30", null)).toBe("too-short");
    expect(view("21:00", null)).toBe("booked");
    expect(view("17:00", null)).toBe("available");
  });
});

describe("toInstantRange (TC-123)", () => {
  const ORIGINAL_TZ = process.env.TZ;
  afterAll(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  });

  it.each(["UTC", "America/New_York", "Asia/Ho_Chi_Minh"])("không đổi theo TZ=%s", (tz) => {
    process.env.TZ = tz;
    expect(toInstantRange("2026-11-13", "18:00", 60)).toEqual({
      startAt: "2026-11-13T11:00:00.000Z",
      endAt: "2026-11-13T12:00:00.000Z",
    });
    expect(toInstantRange("2026-11-25", "23:00", 60).endAt).toBe("2026-11-25T17:00:00.000Z");
    expect(toInstantRange("2026-11-13", "00:00", 90)).toEqual({
      startAt: "2026-11-12T17:00:00.000Z",
      endAt: "2026-11-12T18:30:00.000Z",
    });
  });
});

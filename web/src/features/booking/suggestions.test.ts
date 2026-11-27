import { describe, expect, it } from "vitest";
import type { Cell, CellStatus, CourtCells } from "@/features/browse/types";
import { minutesToHhmm } from "@/lib/format";
import { suggestAlternatives } from "./suggestions";

// Lưới 06:00 – 22:00 (32 ô 30 phút). `busy`: các giờ bắt đầu ô không trống.
function court(
  id: number,
  sportId: number,
  busy: readonly string[] = [],
  status: CellStatus = "BOOKED",
): CourtCells {
  const cells: Cell[] = Array.from({ length: 32 }, (_, i) => {
    const start = minutesToHhmm(6 * 60 + i * 30);
    return { start, status: busy.includes(start) ? status : "AVAILABLE" };
  });
  return { id, name: `Sân ${id}`, sportId, cells };
}

/** Khoảng bận [from, to) theo ô 30 phút. */
function range(from: string, to: string): string[] {
  const [fh, fm] = from.split(":").map(Number);
  const [th, tm] = to.split(":").map(Number);
  const out: string[] = [];
  for (let t = fh * 60 + fm; t < th * 60 + tm; t += 30) out.push(minutesToHhmm(t));
  return out;
}

const attempt = { courtId: 1, start: "18:00", duration: 60 };

describe("suggestAlternatives", () => {
  it("cùng sân: giờ gần nhất trước, tối đa 3", () => {
    // Sân 1 bận 18:00–19:00; 17:00 và 17:30 trống, 19:00… trống
    const grid = [court(1, 7, range("18:00", "19:00"))];
    const result = suggestAlternatives(grid, attempt);
    expect(result).toHaveLength(3);
    // 17:30 cách 30 phút nhưng chỉ 17:30–18:00 trống 30 phút → không đủ 60 phút, loại.
    // 19:00 (cách 60) và 17:00 (cách 60): bằng nhau thì lấy giờ sớm hơn
    expect(result.map((r) => r.start)).toEqual(["17:00", "19:00", "16:30"]);
    expect(result.every((r) => r.courtId === 1)).toBe(true);
  });

  it("ưu tiên cùng sân trước, rồi sân khác cùng môn đúng giờ", () => {
    const grid = [
      court(1, 7, range("18:00", "19:00")),
      court(2, 7), // trống cả ngày, cùng môn
      court(3, 9), // môn khác: không bao giờ được gợi ý
    ];
    const result = suggestAlternatives(grid, attempt, 3);
    expect(result[0]).toMatchObject({ courtId: 1, start: "17:00" });
    expect(result[1]).toMatchObject({ courtId: 1, start: "19:00" });
    expect(result[2]).toMatchObject({ courtId: 1, start: "16:30" });
    expect(result.some((r) => r.courtId === 3)).toBe(false);
    // Cùng sân chỉ còn một giờ: nó đứng đầu, kế đó là sân 2 đúng giờ đã chọn
    const tight = [
      court(1, 7, [...range("06:00", "17:00"), ...range("18:00", "22:00")]),
      court(2, 7),
    ];
    const t = suggestAlternatives(tight, attempt, 3);
    expect(t[0]).toMatchObject({ courtId: 1, start: "17:00" });
    expect(t[1]).toMatchObject({ courtId: 2, start: "18:00" });
  });

  it("sân khác cùng môn đúng giờ xếp trước sân khác giờ gần nhất", () => {
    const grid = [
      // Sân 1 kín hoàn toàn
      court(1, 7, range("06:00", "22:00")),
      // Sân 2 bận đúng 18:00–19:00 nhưng trống giờ khác
      court(2, 7, range("18:00", "19:00")),
      // Sân 3 trống cả ngày
      court(3, 7),
    ];
    const result = suggestAlternatives(grid, attempt, 3);
    expect(result[0]).toMatchObject({ courtId: 3, start: "18:00" });
    // Tiếp theo: các giờ gần nhất trên sân khác
    expect(result[1].start).not.toBe("18:00");
    expect(result).toHaveLength(3);
  });

  it("chỉ gợi ý giờ đủ thời lượng đã chọn", () => {
    // Cần 90 phút. Sân 1 bận 18:00–19:00; 19:00–20:00 chỉ trống 60 phút vì sau đó bận
    const grid = [court(1, 7, [...range("18:00", "19:00"), ...range("20:00", "21:00")])];
    const result = suggestAlternatives(grid, { courtId: 1, start: "18:00", duration: 90 });
    expect(result.map((r) => r.start)).not.toContain("19:00");
    expect(result.map((r) => r.start)).not.toContain("19:30");
    expect(result.map((r) => r.start)).toContain("16:30");
  });

  it("bỏ ô đã qua, ô sân nghỉ", () => {
    const grid = [court(1, 7, [...range("18:00", "19:00"), ...range("06:00", "17:00")], "PAST")];
    const result = suggestAlternatives(grid, attempt);
    expect(result.every((r) => r.start >= "17:00")).toBe(true);
  });

  it("không còn giờ nào: mảng rỗng", () => {
    const grid = [court(1, 7, range("06:00", "22:00")), court(2, 7, range("06:00", "22:00"))];
    expect(suggestAlternatives(grid, attempt)).toEqual([]);
  });

  it("sân đã chọn không còn trong lưới (ngừng nhận đặt): không gợi ý", () => {
    expect(suggestAlternatives([court(2, 7)], attempt)).toEqual([]);
  });

  it("không trả trùng sân + giờ, không trả đúng giờ đã bị trùng trên cùng sân", () => {
    const grid = [court(1, 7), court(2, 7)];
    const result = suggestAlternatives(grid, attempt, 100);
    const keys = result.map((r) => `${r.courtId}@${r.start}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("1@18:00");
    expect(keys).toContain("2@18:00");
  });

  it("limit tuỳ chỉnh", () => {
    expect(suggestAlternatives([court(1, 7), court(2, 7)], attempt, 2)).toHaveLength(2);
  });
});

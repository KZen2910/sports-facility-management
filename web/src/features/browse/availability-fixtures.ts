import type { Availability, Cell, CellStatus } from "./types";

// Dữ liệu lưới giả dùng chung cho test realtime-slots (không dùng ở mã chạy thật).

/** Giờ bắt đầu từng ô 30 phút từ 06:00, `count` ô. */
export const slotStarts = (count = 32): string[] =>
  Array.from({ length: count }, (_, i) => {
    const minutes = 6 * 60 + i * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 === 0 ? "00" : "30"}`;
  });

/** Ô của một sân: mọi ô Trống, trừ các ô trong `override`. */
export const makeCells = (override: Record<string, CellStatus> = {}, count = 32): Cell[] =>
  slotStarts(count).map((start) => ({ start, status: override[start] ?? "AVAILABLE" }));

export function makeAvailability(
  date: string,
  courts: Array<{ id: number; name?: string; sportId?: number; cells?: Cell[] }> = [{ id: 5 }],
  generatedAt = "2026-12-10T02:00:00.000Z",
): Availability {
  return {
    date,
    slotMinutes: 30,
    openTime: "06:00",
    closeTime: "22:00",
    generatedAt,
    courts: courts.map((court) => ({
      id: court.id,
      name: court.name ?? `Sân ${court.id}`,
      sportId: court.sportId ?? 2,
      cells: court.cells ?? makeCells(),
    })),
  };
}

export const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const apiErrorResponse = (status: number, code: string, details?: unknown) =>
  jsonResponse(status, { error: { code, message: "x", details } });

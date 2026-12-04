import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { publicHub } from "../../lib/realtime/public-hub";
import type { SseSink } from "../../lib/realtime/sse";
import { datesFrame, datesInWindow, publishSlots, venueFrame } from "./slots.events";

// Hàm thuần và vỏ của publishSlots (realtime-slots TC-B16, TC-C07..C09). Phần tích hợp với MySQL
// thật nằm ở slots.publish.int.test.ts.

const sink = (): SseSink & { chunks: string[] } => {
  const chunks: string[] = [];
  return {
    chunks,
    write: (c: string) => {
      chunks.push(c);
      return true;
    },
    end: () => undefined,
    destroy: () => undefined,
    writableLength: 0,
    writableEnded: false,
    destroyed: false,
  };
};

afterEach(() => {
  publicHub.shutdown();
  publicHub.resetOptions();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// 2026-12-10 09:00 giờ VN = 02:00 UTC
const NOW = new Date("2026-12-10T02:00:00.000Z");
// 00:00 giờ VN của ngày d (UTC+7) + giờ phút
const vn = (day: string, hhmm = "00:00") => new Date(`${day}T${hhmm}:00.000+07:00`);

describe("datesInWindow", () => {
  it("realtime-slots TC-C07: biên [hôm nay, +13] theo giờ VN", () => {
    const dates = datesInWindow(
      [
        vn("2026-12-09", "23:59"), // hôm qua: không
        vn("2026-12-10", "00:00"), // hôm nay: có
        vn("2026-12-23", "23:59"), // +13: có
        vn("2026-12-24", "00:00"), // +14: không
      ],
      NOW,
    );
    expect(dates).toEqual(["2026-12-10", "2026-12-23"]);
  });

  it("realtime-slots TC-C08: tính theo giờ VN (23:59 / 00:00, 16:59 / 17:00 UTC), không trùng, tăng dần, rỗng", () => {
    expect(datesInWindow([new Date("2026-12-12T16:59:00.000Z")], NOW)).toEqual(["2026-12-12"]);
    expect(datesInWindow([new Date("2026-12-12T17:00:00.000Z")], NOW)).toEqual(["2026-12-13"]);
    expect(datesInWindow([vn("2026-12-12", "23:59"), vn("2026-12-13", "00:00")], NOW)).toEqual([
      "2026-12-12",
      "2026-12-13",
    ]);
    expect(
      datesInWindow(
        [vn("2026-12-15", "18:00"), vn("2026-12-12", "06:00"), vn("2026-12-12", "18:00")],
        NOW,
      ),
    ).toEqual(["2026-12-12", "2026-12-15"]);
    expect(datesInWindow([], NOW)).toEqual([]);
    expect(datesInWindow([vn("2027-02-01", "18:00")], NOW)).toEqual([]);
    // Nửa đêm VN của "hôm nay" tính theo đồng hồ VN: 16:59 UTC vẫn là hôm nay, 17:00 UTC là ngày mai
    expect(
      datesInWindow([vn("2026-12-10", "08:00")], new Date("2026-12-10T16:59:00.000Z")),
    ).toEqual(["2026-12-10"]);
    expect(
      datesInWindow([vn("2026-12-10", "08:00")], new Date("2026-12-10T17:00:00.000Z")),
    ).toEqual([]);
  });

  it("realtime-slots TC-C09: khung chỉ có khoá scope (+ dates), không khoá nào khác", () => {
    const parse = (frame: string) => {
      expect(frame).toMatch(/^event: slots\ndata: .+\n\n$/);
      expect(frame).not.toContain("id:");
      return JSON.parse(frame.split("\n")[1]?.replace("data: ", "") ?? "{}") as object;
    };
    expect(parse(datesFrame(["2026-12-12"]))).toEqual({ scope: "dates", dates: ["2026-12-12"] });
    expect(Object.keys(parse(datesFrame(["2026-12-12"])))).toEqual(["scope", "dates"]);
    expect(parse(venueFrame())).toEqual({ scope: "venue" });
    expect(venueFrame()).toBe('event: slots\ndata: {"scope":"venue"}\n\n');
  });
});

describe("publishSlots", () => {
  it("realtime-slots TC-B16: trả đồng bộ ngay (không promise, không ném) dù câu đọc chậm", async () => {
    vi.useFakeTimers({ toFake: ["setImmediate"] });
    publicHub.add(sink(), { topic: 1, ipKey: "a" });
    const slow = vi
      .spyOn(prisma.booking, "findMany")
      .mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve([] as never), 2000)) as never,
      );
    const result: unknown = publishSlots({ kind: "bookings", bookingIds: [1] });
    expect(result).toBeUndefined();
    // Việc đọc chạy nền (setImmediate), chưa chạm DB lúc hàm trả về
    expect(slow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(slow).toHaveBeenCalledTimes(1);
  });

  it("realtime-slots TC-B17 (đơn vị): không người nghe thì không truy vấn, kênh venue không cần DB", async () => {
    const read = vi.spyOn(prisma.booking, "findMany");
    publishSlots({ kind: "bookings", bookingIds: [1] });
    await new Promise((r) => setImmediate(r));
    expect(read).not.toHaveBeenCalled();

    const s = sink();
    publicHub.add(s, { topic: 7, ipKey: "a" });
    const courtRead = vi.spyOn(prisma.court, "findMany");
    publishSlots({ kind: "venue", venueId: 7 });
    await vi.waitFor(() => expect(s.chunks).toEqual(['event: slots\ndata: {"scope":"venue"}\n\n']));
    expect(courtRead).not.toHaveBeenCalled();
  });

  it("realtime-slots TC-B14 (đơn vị): lỗi đọc chỉ ghi tên lỗi, không ném, không lộ dữ liệu", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    publicHub.add(sink(), { topic: 1, ipKey: "ip-bi-mat" });
    vi.spyOn(prisma.court, "findMany").mockRejectedValue(
      new TypeError("chi tiết nhạy cảm 1.2.3.4"),
    );
    expect(() => publishSlots({ kind: "courts", courtIds: [1] })).not.toThrow();
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    const logged = String(warn.mock.calls[0]?.[0]);
    expect(logged).toContain("TypeError");
    expect(logged).not.toContain("1.2.3.4");
    expect(logged).not.toContain("ip-bi-mat");
  });
});

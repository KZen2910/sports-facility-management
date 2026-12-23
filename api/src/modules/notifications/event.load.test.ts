import { describe, expect, it } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { keptWithin24h } from "./email.load";

// email TC-034 (unit): buổi "vẫn giữ" khi khách huỷ cả chuỗi (AC-03.2) – còn giữ chỗ và bắt đầu
// trong (cancelledAt, cancelledAt + 24 giờ), hai đầu mở.

const AT = new Date("2026-11-25T03:15:00.000Z");
const H = 60 * 60 * 1000;
const at = (ms: number) => new Date(AT.getTime() + ms);
const session = (offsetMs: number, status: BookingStatus = BookingStatus.CONFIRMED) => ({
  startAt: at(offsetMs),
  endAt: at(offsetMs + 90 * 60_000),
  status,
});

describe("email TC-034 – keptWithin24h", () => {
  it("chỉ giữ buổi PENDING / CONFIRMED bắt đầu trong 24 giờ tới, đúng thứ tự đầu vào", () => {
    const inside = session(23 * H, BookingStatus.PENDING);
    const first = session(1);
    const kept = keptWithin24h([first, inside, session(48 * H)], AT);
    expect(kept).toEqual([
      { startAt: first.startAt, endAt: first.endAt },
      { startAt: inside.startAt, endAt: inside.endAt },
    ]);
  });

  it("biên: bắt đầu ĐÚNG lúc huỷ hoặc ĐÚNG +24 giờ → không giữ; +24 giờ − 1 ms → giữ", () => {
    expect(keptWithin24h([session(0)], AT)).toEqual([]);
    expect(keptWithin24h([session(24 * H)], AT)).toEqual([]);
    expect(keptWithin24h([session(24 * H - 1)], AT)).toHaveLength(1);
    expect(keptWithin24h([session(-1)], AT)).toEqual([]);
  });

  it.each([BookingStatus.CANCELLED, BookingStatus.CHECKED_IN])(
    "trạng thái %s → không giữ",
    (status) => {
      expect(keptWithin24h([session(H, status)], AT)).toEqual([]);
    },
  );

  it("không có buổi → mảng rỗng", () => {
    expect(keptWithin24h([], AT)).toEqual([]);
  });
});
